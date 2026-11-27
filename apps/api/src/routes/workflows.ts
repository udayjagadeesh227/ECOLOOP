import express, { Router, type Request } from 'express';
import { Prisma, type PickupStatus } from '../generated/prisma/client.js';
import { currentProfile, requireRole } from '../middleware/authorization.js';
import { route } from '../http.js';
import { benefits } from './benefits.js';
import { tracking } from './tracking.js';
import { workspace, statuses } from '../services/workspaces.js';
import { assign, cancel, collectAction, saveProfile, schedulePickup, transact, type Input } from '../services/operations.js';
import { field, quantity, requireValue, uuid } from '../services/pickup-rules.js';

function filters(req: Request): Prisma.PickupBookingWhereInput {
  const { status, date, areaId } = req.query;
  const where: Prisma.PickupBookingWhereInput = {};
  if (status) {
    requireValue(statuses.includes(status as PickupStatus), 'Unknown pickup status.');
    where.status = status as PickupStatus;
  }
  if (areaId) where.address = { areaId: uuid(areaId) };
  if (date) {
    requireValue(typeof date === 'string' && /^\d{4}-\d\d-\d\d$/.test(date), 'Invalid filter date.');
    const start = new Date(date + 'T00:00:00+05:30');
    requireValue(Number.isFinite(+start), 'Invalid filter date.');
    where.scheduledAt = { gte: start, lt: new Date(+start + 86400000) };
  }
  return where;
}
export function workflows() {
  const router = Router();
  for (const role of ['HOUSEHOLD','COLLECTOR','ADMIN'] as const) {
    router.use('/' + role.toLowerCase(), requireRole(role));
    router.get('/' + role.toLowerCase() + '/workspace', route(async (req, res) => {
      res.json(await workspace(currentProfile(res), role === 'ADMIN' ? filters(req) : {}, req.query.previewNotifications !== 'false'));
    }));
  }
  router.use(express.json({ limit: '16kb' }));
  router.post('/admin/collectors', route(async (req, res) => {
    const { addCollector } = await import('../services/collectors.js');
    await addCollector(currentProfile(res).id, req.body ?? {});
    res.status(201).json({ok:true});
  }));
  router.use(tracking());
  router.use(benefits());
  type Tx = Prisma.TransactionClient;
  function post(path: string, action: (db: Tx, actor: string, body: Input, req: Request) => Promise<unknown>) {
    router.post(path, route(async (req, res) => {
      const body = req.body ?? {};
      requireValue(typeof body === 'object' && !Array.isArray(body), 'Expected a JSON object.');
      await transact(db => action(db, currentProfile(res).id, body, req));
      res.json({ ok: true });
    }));
  }
  post('/household/profile', saveProfile);
  post('/household/pickups', (db, actor, body) => schedulePickup(db, actor, body));
  post('/household/pickups/:id/reschedule', (db, actor, body, req) => schedulePickup(db, actor, body, uuid(req.params.id)));
  post('/household/pickups/:id/cancel', (db, actor, _body, req) => cancel(db, actor, uuid(req.params.id)));
  post('/admin/pickups/:id/assign', (db, actor, body, req) => assign(db, actor, uuid(req.params.id), uuid(body.collectorId)));
  for (const [action, target] of Object.entries({ accept: 'ACCEPTED', start: 'IN_PROGRESS', missed: 'MISSED', complete: 'COMPLETED' } as const)) {
    post('/collector/pickups/:id/' + action, (db, actor, body, req) => collectAction(db, actor, uuid(req.params.id), target, body));
  }
  post('/admin/areas', async (db, _actor, body) => {
    const name = field(body.name, 'area name');
    const morningTime = field(body.morningTime, 'morning time');
    const eveningTime = field(body.eveningTime, 'evening time');
    requireValue(/^(0\d|1[01]):[0-5]\d$/.test(morningTime) && /^(1[2-9]|2[0-3]):[0-5]\d$/.test(eveningTime), 'Choose morning and afternoon/evening times.');
    const anchor = field(body.scheduleAnchor, 'schedule anchor', 10);
    const scheduleAnchor = new Date(anchor + 'T00:00:00Z');
    requireValue(Number.isFinite(+scheduleAnchor) && scheduleAnchor.toISOString().slice(0,10) === anchor, 'Choose a valid anchor date.');
    requireValue(typeof body.active === 'boolean', 'Choose area availability.');
    const data = { name, morningTime, eveningTime, scheduleAnchor, active: body.active };
    if (body.id) await db.serviceArea.update({ where: { id: uuid(body.id) }, data });
    else await db.serviceArea.create({ data });
  });
  post('/admin/collectors/:id/area', async (db, _actor, body, req) => {
    const serviceAreaId = uuid(body.areaId);
    requireValue(await db.serviceArea.findFirst({ where: { id: serviceAreaId, active: true } }), 'Select an active area.');
    await db.collectorProfile.update({ where: { userId: uuid(req.params.id) }, data: { serviceAreaId } });
  });
  post('/admin/rates', async (db, _actor, body) => {
    requireValue(body.kind === 'DRY' || body.kind === 'WET', 'Choose a waste category.');
    const category = await db.wasteCategory.findUnique({ where: { kind: body.kind } });
    requireValue(category, 'Run demo setup first.', 409);
    await db.wastePointRate.create({ data: { categoryId: category.id, effectiveAt: new Date(), pointsPerKg: quantity(body.pointsPerKg, 1000) } });
  });
  return router;
}

