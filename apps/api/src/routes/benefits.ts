import { Router } from 'express';
import { prisma } from '../db/prisma.js';
import { route } from '../http.js';
import { currentProfile } from '../middleware/authorization.js';
import { transact, type Input } from '../services/operations.js';
import { field, quantity, requireValue, uuid } from '../services/pickup-rules.js';
import { leaderboard, monthDate, notify, periodOf, progressView, reconcile, type Tx } from '../services/gamification.js';
import { changeRedemption, redeem, reviewMiss } from '../services/redemptions.js';

export const topics = ['Missed collection','Collector behaviour','Incorrect waste weight','Incorrect reward points','Service-related complaint','General feedback'];
function choice<T extends string>(value: unknown, values: readonly T[]): T {
  const match = values.find(item => item === value);
  requireValue(match, 'Choose a valid option.');
  return match;
}
function integer(value: unknown, min = 0) {
  const n = quantity(value, 1000000);
  requireValue(n.isInteger() && n.gte(min), 'Enter a whole number of at least ' + min + '.');
  return n.toNumber();
}
function positive(value: unknown) {
  const n = quantity(value, 1000000);
  requireValue(n.gt(0), 'Enter a positive quantity.');
  return n;
}
function activeFlag(value: unknown) {
  requireValue(typeof value === 'boolean', 'Choose availability.');
  return value;
}
const newest = { createdAt: 'desc' as const };
function requests(walletId?: string) {
  return prisma.redemptionRequest.findMany({ where: { walletId }, orderBy: newest, select: {
    id: true, rewardName: true, pointsCost: true, rewardType: true, simulatedRupees: true, status: true, createdAt: true,
    product: { select: { name: true } }, ...(!walletId && { wallet: { select: { household: { select: { user: { select: { name: true } } } } } } }),
  } });
}
// Mounted after the workspace router's database-backed role guards and JSON parser.
export function benefits() {
  const router = Router();
  function post(path: string, action: (db: Tx, actor: string, body: Input, id: string) => Promise<unknown>) {
    router.post(path, route(async (req, res) => {
      const body = req.body ?? {};
      requireValue(typeof body === 'object' && !Array.isArray(body), 'Expected a JSON object.');
      const id = req.params.id ? uuid(req.params.id) : '';
      await transact(db => action(db, currentProfile(res).id, body, id));
      res.json({ ok: true });
    }));
  }
  router.get('/household/progress', route(async (req,res) => {
    res.json(await progressView(prisma, currentProfile(res).id, monthDate(req.query.month ?? periodOf())));
  }));
  router.get('/household/leaderboard', route(async (req,res) => {
    const month = req.query.scope === 'all' ? undefined : monthDate(req.query.month ?? periodOf());
    res.json(await leaderboard(prisma, currentProfile(res).id, month));
  }));
  for (const role of ['household','admin']) {
    router.get('/'+role+'/rewards', route(async (_req,res) => {
      res.json(await prisma.rewardProduct.findMany({ where: role === 'household' ? {active:true} : {}, orderBy: { name:'asc' } }));
    }));
    router.get('/'+role+'/redemptions', route(async (_req,res) => { res.json(await requests(role === 'household' ? currentProfile(res).id : undefined)); }));
    router.get('/'+role+'/feedback', route(async (_req,res) => {
      res.json(await prisma.feedback.findMany({ where: role === 'household' ? {authorId:currentProfile(res).id} : {}, orderBy: newest,
        include: role === 'admin' ? {author:{select:{name:true}}} : undefined }));
    }));
  }
  router.get('/household/notifications', route(async (_req,res) => {
    res.json(await prisma.notification.findMany({ where: { userId:currentProfile(res).id }, orderBy: newest }));
  }));
  router.get('/admin/targets', route(async (_req,res) => { res.json(await prisma.monthlyTarget.findMany({orderBy:{month:'desc'}})); }));
  router.get('/admin/achievements', route(async (_req,res) => { res.json(await prisma.achievement.findMany({orderBy:{name:'asc'}})); }));
  router.get('/admin/misses', route(async (_req,res) => {
    const [misses, reviews] = await Promise.all([
      prisma.missedAppointment.findMany({ orderBy: { recordedAt: 'desc' }, include: { pickup: { select: { scheduledAt: true, address: { select: { household: { select: { user: { select: {name:true} } } } } } } } } }),
      prisma.auditLog.findMany({ where: { entityType: 'MissedAppointment' }, select: { entityId:true, details:true } }),
    ]);
    const byPickup = new Map(reviews.map(review => [review.entityId,review.details]));
    res.json(misses.map(miss => ({...miss, review:byPickup.get(miss.pickupId) ?? null})));
  }));
  post('/household/redemptions', (db,id,b) => redeem(db,id,uuid(b.productId),uuid(b.requestId),integer(b.expectedCost,1)));
  post('/household/redemptions/:id/cancel', (db,actor,_b,id) => changeRedemption(db,actor,id,'CANCELLED',true));
  post('/admin/redemptions/:id', (db,actor,b,id) => changeRedemption(db,actor,id,choice(b.status,['APPROVED','REJECTED','FULFILLED'] as const),false));
  post('/admin/misses/:id', (db,actor,b,id) => reviewMiss(db,actor,id,b.validation,b.remarks));
  post('/household/notifications/:id/read', async (db,actor,_b,id) => {
    const note = await db.notification.findFirst({where:{id,userId:actor}});
    requireValue(note,'Notification unavailable.',404);
    if (!note.readAt) await db.notification.update({where:{id},data:{readAt:new Date()}});
  });
  post('/household/feedback', async (db,actor,b) => {
    const category = choice(b.category,topics);
    await db.feedback.create({data:{authorId:actor,category,kind:category === 'General feedback' ? 'FEEDBACK' : 'COMPLAINT',message:field(b.message,'message',2000)}});
  });
  post('/admin/feedback/:id', async (db,_actor,b,id) => {
    const status = choice(b.status,['IN_REVIEW','RESOLVED','CLOSED']);
    const remarks = field(b.remarks,'resolution remarks',1000);
    const item = await db.feedback.findUniqueOrThrow({where:{id}});
    requireValue(item.status !== 'CLOSED' && (status !== 'CLOSED' || item.status === 'RESOLVED'), 'Resolve the submission before closing it. Closed submissions are final.',409);
    const resolvedAt = status === 'IN_REVIEW' ? null : item.resolvedAt ?? new Date();
    await db.feedback.update({where:{id},data:{status,remarks,resolvedAt}});
    await notify(db,item.authorId,'Feedback ' + status.toLowerCase().replace('_',' '),item.category + ' · ' + remarks);
  });
  post('/admin/targets', async (db,_actor,b) => {
    const month = monthDate(b.month);
    const dryKg = positive(b.dryKg), wetKg = positive(b.wetKg);
    const existing = await db.monthlyTarget.findUnique({where:{month}});
    for (const kind of ['DRY_BONUS','WET_BONUS'] as const) {
      const changed = existing && (kind === 'DRY_BONUS' ? !existing.dryKg.eq(dryKg) : !existing.wetKg.eq(wetKg));
      if (changed) requireValue(!await db.rewardTransaction.count({where:{period:month,kind}}),
        'A household has already reached this target. Configure the new weight for another month.',409);
    }
    const data = { configured:true,dryKg,wetKg,targetKg:dryKg.plus(wetKg),dryBonus:integer(b.dryBonus),wetBonus:integer(b.wetBonus) };
    await db.monthlyTarget.upsert({where:{month},create:{month,...data},update:data});
    await reconcile(db,month);
  });
  post('/admin/achievements', async (db,_actor,b) => {
    const metric = choice(b.metric,['COLLECTIONS','TOTAL_KG','STREAK','TARGETS']);
    const threshold = positive(b.threshold);
    requireValue(metric === 'TOTAL_KG' || threshold.isInteger(),'Enter a whole-number count.');
    const data = {metric,threshold,name:field(b.name,'name'),description:field(b.description,'description',500),active:activeFlag(b.active)};
    if (b.id) await db.achievement.update({where:{id:uuid(b.id)},data});
    else await db.achievement.create({data:{...data,code:field(b.code,'achievement code',60)}});
    await reconcile(db,monthDate(periodOf()));
  });
  post('/admin/rewards', async (db,_actor,b) => {
    const type = choice(b.type,['PRODUCT','DISCOUNT','SIMULATED_CASH']);
    const rupeesPer100 = positive(b.rupeesPer100 ?? 10);
    requireValue(rupeesPer100.decimalPlaces() <= 2, 'Use up to two decimal places for the conversion rate.');
    const data = {name:field(b.name,'name'),description:field(b.description,'description',500),type,rupeesPer100,
      pointsCost:integer(b.pointsCost,1),stock:integer(b.stock),active:activeFlag(b.active)};
    requireValue(type !== 'SIMULATED_CASH' || rupeesPer100.times(data.pointsCost).div(100).lt(10000000000), 'Simulated value exceeds the catalogue limit.');
    if (b.id) {
      // A stale catalogue form must not put reserved stock back on sale.
      const updated = await db.rewardProduct.updateMany({where:{id:uuid(b.id),stock:integer(b.previousStock)},data});
      requireValue(updated.count,'Stock changed. Refresh the catalogue before editing.',409);
    } else await db.rewardProduct.create({data});
  });
  return router;
}
