import type { RedemptionStatus } from '../generated/prisma/client.js';
import { monthDate, monthRange, notify, periodOf, refreshProgress, type Tx } from './gamification.js';
import { field, requireValue } from './pickup-rules.js';

// Each new deduction records which earning months paid for it. Refunds release exactly those lots.
export async function availableLots(db: Tx, walletId: string) {
  const [wallet, ledger] = await Promise.all([
    db.rewardWallet.findUniqueOrThrow({ where: { householdId: walletId } }),
    db.rewardTransaction.findMany({ where: { walletId }, include: { collection: { select: { collectedAt: true } }, redemption: { select: { funding: true } } } }),
  ]);
  const lots: Record<string,number> = {};
  const refunded = new Set(ledger.filter(row => row.kind === 'REFUND').map(row => row.redemptionId));
  let unknownSpent = 0;
  let carrySpent = 0;
  for (const row of ledger) {
    if (row.kind === 'REFUND') continue;
    if (row.kind === 'REDEMPTION_DEBIT') {
      if (refunded.has(row.redemptionId)) continue;
      const allocation = row.redemption?.funding;
      if (!allocation || typeof allocation !== 'object' || Array.isArray(allocation)) {
        unknownSpent -= row.points;
        continue;
      }
      for (const [key, amount] of Object.entries(allocation)) {
        if (typeof amount !== 'number') continue;
        if (key === 'carry') carrySpent += amount;
        else if (key === 'unattributed') unknownSpent += amount;
        else lots[key] = (lots[key] ?? 0) - amount;
      }
    } else {
      const key = row.period?.toISOString().slice(0,7) ?? periodOf(row.collection?.collectedAt ?? row.createdAt);
      lots[key] = (lots[key] ?? 0) + row.points;
    }
  }
  // Legacy debits lack funding attribution. Only penalize a month for points provably still there.
  const opening = wallet.balance - ledger.reduce((sum,r) => sum+r.points,0);
  const uncertain = unknownSpent + Math.max(0, carrySpent - opening);
  for (const key of Object.keys(lots)) lots[key] = Math.max(0, lots[key] - uncertain);
  const guaranteedCarry = Math.max(0, opening - carrySpent - unknownSpent);
  return { balance: wallet.balance, lots, guaranteedCarry };
}
export async function redeem(db: Tx, walletId: string, productId: string, id: string, expectedCost: number) {
  const previous = await db.redemptionRequest.findUnique({ where: { id } });
  if (previous) {
    requireValue(previous.walletId === walletId && previous.productId === productId, 'Request identifier unavailable.', 409);
    return;
  }
  const product = await db.rewardProduct.findUnique({ where: { id: productId } });
  requireValue(product?.active && product.stock > 0, 'This reward is unavailable.', 409);
  requireValue(product.pointsCost === expectedCost, 'The reward price changed. Refresh the catalogue before redeeming.', 409);
  const { balance, lots, guaranteedCarry } = await availableLots(db, walletId);
  requireValue(balance >= product.pointsCost, 'You need more points for this reward.', 409);
  const funding: Record<string,number> = {};
  let remaining = product.pointsCost;
  for (const key of Object.keys(lots).sort().reverse()) {
    if (!remaining) break;
    if (!lots[key]) continue;
    funding[key] = Math.min(remaining, lots[key]);
    remaining -= funding[key];
  }
  if (remaining) {
    // Preserve ambiguity across later legacy refunds. An untraceable deduction
    // cannot be treated as having definitely spent the household's opening balance.
    const carry = Math.min(remaining, guaranteedCarry);
    if (carry) funding.carry = carry;
    if (remaining > carry) funding.unattributed = remaining - carry;
  }
  const stock = await db.rewardProduct.updateMany({ where: { id: productId, active: true, stock: { gt: 0 } }, data: { stock: { decrement: 1 } } });
  requireValue(stock.count, 'This reward is unavailable.', 409);
  const charged = await db.rewardWallet.updateMany({ where: { householdId: walletId, balance: { gte: product.pointsCost } }, data: { balance: { decrement: product.pointsCost } } });
  requireValue(charged.count, 'Insufficient available points.', 409);
  await db.redemptionRequest.create({ data: { id, walletId, productId, pointsCost: product.pointsCost, funding,
    rewardName: product.name, rewardType: product.type,
    simulatedRupees: product.type === 'SIMULATED_CASH' ? product.rupeesPer100.times(product.pointsCost).div(100).toDecimalPlaces(2) : null } });
  await db.rewardTransaction.create({ data: { walletId, redemptionId: id, kind: 'REDEMPTION_DEBIT', points: -product.pointsCost } });
  await notify(db, walletId, 'Redemption requested', product.name + ' · ' + product.pointsCost + ' points deducted.');
}

export async function changeRedemption(db: Tx, actorId: string, id: string, status: RedemptionStatus, household: boolean) {
  const request = await db.redemptionRequest.findFirst({ where: { id, ...(household && {walletId: actorId}) }, include: { product: true } });
  requireValue(request, 'Redemption unavailable.', 404);
  if (request.status === status) return;
  const valid = request.status === 'PENDING' ? ['APPROVED','REJECTED','CANCELLED'] : request.status === 'APPROVED' ? ['FULFILLED','REJECTED'] : [];
  requireValue(valid.includes(status), 'This redemption has already changed status.', 409);
  const { walletId, productId, pointsCost } = request;
  await db.redemptionRequest.update({ where: { id }, data: { status } });
  if (status === 'REJECTED' || status === 'CANCELLED') {
    const debit = await db.rewardTransaction.findUnique({ where: { redemptionId_kind: { redemptionId: id, kind: 'REDEMPTION_DEBIT' } } });
    requireValue(debit?.points === -pointsCost, 'The original deduction needs review before refunding.', 409);
    await db.rewardTransaction.create({ data: { walletId, redemptionId: id, kind: 'REFUND', points: pointsCost } });
    await db.rewardWallet.update({ where: { householdId: walletId }, data: { balance: { increment: pointsCost } } });
    await db.rewardProduct.update({ where: { id: productId }, data: { stock: { increment: 1 } } });
  }
  await db.auditLog.create({ data: { actorId, entityType: 'RedemptionRequest', entityId: id, action: status } });
  await notify(db, walletId, 'Redemption ' + status.toLowerCase(), request.rewardName ?? request.product.name);
}

export async function reviewMiss(db: Tx, actorId: string, pickupId: string, decision: unknown, remarks: unknown) {
  requireValue(decision === 'HOUSEHOLD' || decision === 'EXCUSED', 'Choose a valid decision.');
  const note = field(remarks, 'review reason', 500);
  const miss = await db.missedAppointment.findUnique({ where: { pickupId }, include: { pickup: { include: { address: true } } } });
  requireValue(miss && miss.pickup.status === 'MISSED', 'Missed appointment unavailable.', 404);
  if (miss.validation === decision) return;
  requireValue(miss.validation === 'PENDING', 'This appointment has already been reviewed.', 409);
  const walletId = miss.pickup.address.householdId;
  const period = periodOf(miss.pickup.scheduledAt);
  const month = monthDate(period);
  await db.missedAppointment.update({ where: { pickupId }, data: { validation: decision, reviewedAt: new Date() } });
  const count = await db.missedAppointment.count({ where: { validation: 'HOUSEHOLD', pickup: { address: { householdId: walletId }, scheduledAt: monthRange(month) } } });
  await db.auditLog.create({ data: { actorId, entityType: 'MissedAppointment', entityId: pickupId, action: decision, details: { note, period, count } } });
  await notify(db, walletId, 'Missed appointment reviewed', note + ' · ' + count + ' validated household misses in ' + period + '.');
  if (decision === 'HOUSEHOLD') {
    await refreshProgress(db, walletId, month);
    if (count < 4 || await db.rewardTransaction.findUnique({ where: { walletId_kind_period: { walletId, kind: 'MONTH_PENALTY', period: month } } })) return;
    const { lots, balance } = await availableLots(db, walletId);
    const amount = Math.min(balance, lots[period] ?? 0);
    const penalty = await db.rewardTransaction.create({ data: { walletId, kind: 'MONTH_PENALTY', period: month, points: -amount } });
    await db.rewardWallet.update({ where: { householdId: walletId }, data: { balance: { decrement: amount } } });
    await db.auditLog.create({ data: { actorId, entityType: 'RewardTransaction', entityId: penalty.id, action: 'MONTH_PENALTY', details: { period, count, amount, pickupId } } });
    await notify(db, walletId, 'Monthly points adjustment', amount + ' unspent points from ' + period + ' deducted after four validated misses.');
  }
}
