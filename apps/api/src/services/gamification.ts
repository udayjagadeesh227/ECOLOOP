import { createHash } from 'node:crypto';
import { Prisma, type RewardKind } from '../generated/prisma/client.js';
import { requireValue } from './pickup-rules.js';

export type Tx = Prisma.TransactionClient;
const kolkataOffset = 19_800_000;
export function periodOf(instant = new Date()) {
  return new Date(+instant + kolkataOffset).toISOString().slice(0, 7);
}
export function monthDate(period: unknown) {
  requireValue(typeof period === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(period), 'Choose a calendar month.');
  return new Date(period + '-01T00:00:00Z');
}
export function monthRange(month: Date) {
  const next = new Date(month);
  next.setUTCMonth(next.getUTCMonth() + 1);
  return { gte: new Date(+month - kolkataOffset), lt: new Date(+next - kolkataOffset) };
}
export function notify(db: Tx, userId: string, title: string, message: string, eventKey?: string) {
  return db.notification.createMany({ data: [{ userId, title, message, eventKey }], skipDuplicates: true });
}
export function streakOf(events: { status: string; scheduledAt: Date }[]) {
  let currentCount = 0, longestCount = 0;
  let lastCollectedAt: Date | null = null;
  for (const event of events) {
    if (event.status === 'COMPLETED') {
      currentCount++;
      lastCollectedAt = event.scheduledAt;
      longestCount = Math.max(longestCount, currentCount);
    } else currentCount = 0;
  }
  return { currentCount, longestCount, lastCollectedAt };
}
async function participation(db: Tx, householdId: string) {
  return db.pickupBooking.findMany({
    where: { address: { householdId }, additional: false, OR: [
      { status: 'COMPLETED' }, { status: 'MISSED', missed: { validation: 'HOUSEHOLD' } },
    ] }, select: { status: true, scheduledAt: true, id: true }, orderBy: [{ scheduledAt: 'asc' }, { id: 'asc' }],
  });
}
async function weights(db: Tx, householdId: string, month?: Date) {
  const rows = await db.collectionWeight.groupBy({ by: ['categoryId'], where: { collection: {
    assignment: { pickup: { address: { householdId } } }, ...(month && { collectedAt: monthRange(month) }),
  } }, _sum: { kilograms: true } });
  const categories = await db.wasteCategory.findMany();
  const kg = (kind: string) => rows.find(row => row.categoryId === categories.find(c => c.kind === kind)?.id)?._sum.kilograms ?? new Prisma.Decimal(0);
  return { dryKg: kg('DRY'), wetKg: kg('WET') };
}
export const bonusKinds: RewardKind[] = ['DRY_BONUS','WET_BONUS'];
export async function progressView(db: Tx, householdId: string, month: Date) {
  const [target, totals, credits, events, definitions, earned, lifetime, collections, targets] = await Promise.all([
    db.monthlyTarget.findUnique({ where: { month } }), weights(db, householdId, month),
    db.rewardTransaction.findMany({ where: { walletId: householdId, period: month, kind: { in: bonusKinds } } }),
    participation(db, householdId), db.achievement.findMany({ orderBy: [{ threshold: 'asc' },{ code: 'asc' }] }),
    db.householdAchievement.findMany({ where: { householdId } }), weights(db, householdId),
    db.collectionRecord.count({ where: { assignment: { pickup: { address: { householdId } } } } }),
    db.rewardTransaction.count({ where: { walletId: householdId, kind: { in: bonusKinds } } }),
  ]);
  const streak = streakOf(events);
  const metrics: Record<string,number> = { COLLECTIONS: collections, TOTAL_KG: lifetime.dryKg.plus(lifetime.wetKg).toNumber(), STREAK: streak.longestCount, TARGETS: targets };
  const achievements = definitions.map(a => ({ ...a, value: metrics[a.metric], awardedAt: earned.find(e => e.achievementId === a.id)?.awardedAt ?? null })).filter(a => a.active || a.awardedAt);
  return { month, target: target?.configured ? target : null, ...totals, credits: credits.map(c => ({ kind: c.kind, points: c.points })), streak, recent: events.slice(-10).reverse(), achievements };
}

export async function refreshProgress(db: Tx, householdId: string, month: Date) {
  const view = await progressView(db, householdId, month);
  const { dryKg, wetKg, target, streak } = view;
  let newCompletions = 0;
  if (target) {
    const data = { dryKg, wetKg, collectedKg: dryKg.plus(wetKg) };
    await db.monthlyProgress.upsert({ where: { householdId_month: { householdId, month } }, create: { householdId, month, ...data }, update: data });
    for (const kind of ['DRY_BONUS','WET_BONUS'] as const) {
      const dry = kind === 'DRY_BONUS';
      if ((dry ? dryKg.lt(target.dryKg) : wetKg.lt(target.wetKg)) || view.credits.some(c => c.kind === kind)) continue;
      const points = dry ? target.dryBonus : target.wetBonus;
      const credit = await db.rewardTransaction.createMany({ data: [{ walletId: householdId, period: month, kind, points }], skipDuplicates: true });
      if (!credit.count) continue;
      newCompletions++;
      await db.rewardWallet.update({ where: { householdId }, data: { balance: { increment: points } } });
      await notify(db, householdId, 'Monthly target complete', (dry ? 'Dry' : 'Wet') + ' target reached for ' + month.toISOString().slice(0,7) + '. Bonus: ' + points + ' points.');
    }
  }
  await db.collectionStreak.upsert({ where: { householdId }, create: { householdId, ...streak }, update: streak });
  for (const a of view.achievements) {
    const value = a.value + (a.metric === 'TARGETS' ? newCompletions : 0);
    if (!a.active || a.awardedAt || a.threshold.gt(value)) continue;
    const award = await db.householdAchievement.createMany({ data: [{ householdId, achievementId: a.id }], skipDuplicates: true });
    if (award.count) await notify(db, householdId, 'Achievement unlocked', a.name + ' — ' + a.description);
  }
}
export async function reconcile(db: Tx, month: Date) {
  const households = await db.householdProfile.findMany({ where: { addresses: { some: { pickups: { some: { status: 'COMPLETED' } } } } }, select: { userId: true } });
  for (const h of households) await refreshProgress(db, h.userId, month);
}

export async function leaderboard(db: Tx, householdId: string, month?: Date) {
  const scoreKinds: RewardKind[] = [...bonusKinds, 'MONTH_PENALTY'];
  const scores = await db.rewardTransaction.groupBy({ by: ['walletId'], _sum: { points: true }, where: { OR: [
    { kind: 'COLLECTION_CREDIT', ...(month && { collection: { collectedAt: monthRange(month) } }) },
    { kind: { in: scoreKinds }, ...(month && { period: month }) },
  ] } });
  const households = await db.householdProfile.findMany({ select: { userId: true } });
  const byId = new Map(scores.map(s => [s.walletId, s._sum.points ?? 0]));
  const sorted = households.map(h => ({ alias: 'Household ' + createHash('sha256').update(h.userId).digest('hex').slice(0,16),
    points: byId.get(h.userId) ?? 0, mine: h.userId === householdId })).sort((a,b) => b.points-a.points || a.alias.localeCompare(b.alias));
  const ranked = sorted.map((r,i) => ({ ...r, rank: i+1 }));
  return { leaders: ranked.slice(0,20), own: ranked.find(r => r.mine) };
}
