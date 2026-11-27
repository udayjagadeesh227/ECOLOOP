import { prisma } from '../db/prisma.js';
import { Prisma, type PickupStatus } from '../generated/prisma/client.js';
import { HttpError } from '../http.js';
import { field, pointsFor, quantity, requireValue, slots, transition, uuid } from './pickup-rules.js';

import { monthDate, notify, periodOf, refreshProgress } from './gamification.js';
import { point } from './locations.js';

type Tx = Prisma.TransactionClient;
export type Input = Record<string, unknown>;

export async function transact<T>(operation: (db: Tx) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await prisma.$transaction(operation, { isolationLevel: 'Serializable', timeout: 15000 });
    } catch (error) {
      // The pg adapter can report serialization failures directly at COMMIT.
      const adapterCause = error instanceof Error && error.name === 'DriverAdapterError'
        ? error.cause as { kind?: string; originalCode?: string } | undefined : undefined;
      if (adapterCause?.kind === 'TransactionWriteConflict' || adapterCause?.originalCode === '40001') {
        if (attempt < 3) continue;
        throw new HttpError(409, 'Concurrent pickup change. Refresh and try again.');
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2034' && attempt < 3) continue;
        if (['P2034', 'P2002'].includes(error.code)) throw new HttpError(409, 'Another change conflicts with this request. Refresh and try again.');
        if (error.code === 'P2025') throw new HttpError(404, 'Record unavailable.');
      }
      throw error;
    }
  }
}

export function currentAddress(db: Tx, householdId: string) {
  return db.householdAddress.findFirst({ where: { householdId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], include: { area: true } });
}
export async function saveProfile(db: Tx, id: string, body: Input) {
  const name = field(body.name, 'household name');
  const phone = field(body.phone, 'contact number', 20);
  requireValue(/^\+?[\d ()-]{7,19}$/.test(phone) && phone.replace(/\D/g, '').length >= 7, 'Enter a valid contact number.');
  const address = { areaId: uuid(body.areaId), line1: field(body.line1, 'street address', 250), city: field(body.city, 'city'), postalCode: field(body.postalCode, 'postal code', 6) };
  requireValue(/^\d{6}$/.test(address.postalCode), 'Enter a six-digit postal code.');
  requireValue(await db.serviceArea.findFirst({ where: { id: address.areaId, active: true } }), 'Select an active service area.');
  const previous = await currentAddress(db, id);
  const pin=body.latitude!==undefined || body.longitude!==undefined ? point(body) : null;
  const oldPin=pin && previous ? await db.addressPoint.findUnique({where:{addressId:previous.id}}) : null;
  if (!previous || previous.areaId !== address.areaId || previous.line1 !== address.line1 || previous.city !== address.city || previous.postalCode !== address.postalCode || (pin && (pin.latitude!==oldPin?.latitude || pin.longitude!==oldPin?.longitude))) {
    await db.householdAddress.create({ data: { ...address, householdId: id, label: 'Home',...(pin && {point:{create:pin}}) } });
  }
  await db.user.update({ where: { id }, data: { name, household: { update: { phone } } } });
}

export async function schedulePickup(db: Tx, actorId: string, body: Input, pickupId?: string) {
  const previous = pickupId ? await db.pickupBooking.findFirst({ where: { id: pickupId, address: { householdId: actorId } } }) : null;
  if (pickupId) {
    requireValue(previous, 'Pickup unavailable.', 404);
    transition(previous.status, 'BOOKED');
    requireValue(previous.scheduledAt > new Date(), 'The pickup time has passed.', 409);
  }
  const address = previous ? await db.householdAddress.findUnique({where:{id:previous.addressId},include:{area:true}}) : await currentAddress(db, actorId);
  requireValue(address, 'Save your household address first.', 409);
  const { additional, dry, wet, scheduledAt } = body;
  requireValue(typeof additional === 'boolean' && typeof dry === 'boolean' && typeof wet === 'boolean' && (dry || wet), 'Choose pickup type and waste categories.');
  requireValue(typeof scheduledAt === 'string' && slots(address.area, additional).includes(scheduledAt), 'Select an available future slot.');
  const when = new Date(scheduledAt);
  const conflicting = await db.pickupBooking.findFirst({ where: { address: { householdId: actorId }, scheduledAt: when, status: { not: 'CANCELLED' }, ...(pickupId && { id: { not: pickupId } }) } });
  requireValue(!conflicting, 'You already have a booking in this slot.', 409);
  const data = { addressId: address.id, additional, dry, wet, scheduledAt: when, history: { create: { actorId, status: 'BOOKED' as const } } };
  const pickup = pickupId ? await db.pickupBooking.update({ where: { id: pickupId }, data }) : await db.pickupBooking.create({ data });
  await notify(db, actorId, pickupId ? 'Pickup rescheduled' : 'Pickup confirmed', when.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST');
  return pickup;
}

export async function cancel(db: Tx, actorId: string, id: string) {
  const pickup = await db.pickupBooking.findFirst({ where: { id, address: { householdId: actorId } } });
  requireValue(pickup, 'Pickup unavailable.', 404);
  requireValue(pickup.scheduledAt > new Date(), 'The pickup time has passed.', 409);
  transition(pickup.status, 'CANCELLED');
  await setStatus(db, id, actorId, 'CANCELLED');
  await notify(db, actorId, 'Pickup cancelled', 'Your pickup booking has been cancelled.');
}
async function setStatus(db: Tx, id: string, actorId: string, status: PickupStatus) {
  if (['CANCELLED','COMPLETED','MISSED','ASSIGNED'].includes(status)) {
    await db.collectorPosition.updateMany({where:{pickupId:id},data:{
      sessionId:null,latitude:null,longitude:null,accuracy:null,measuredAt:null,
    }});
  }
  return db.pickupBooking.update({ where: { id }, data: { status, history: { create: { actorId, status } } } });
}

export async function assign(db: Tx, actorId: string, id: string, collectorId: string) {
  const pickup = await db.pickupBooking.findUnique({ where: { id }, include: { address: true } });
  requireValue(pickup, 'Pickup unavailable.', 404);
  transition(pickup.status, 'ASSIGNED');
  requireValue(await db.collectorProfile.findFirst({ where: { userId: collectorId, serviceAreaId: pickup.address.areaId } }), 'Choose a collector serving this pickup area.');
  await db.collectorAssignment.upsert({ where: { pickupId: id }, create: { pickupId: id, collectorId }, update: { collectorId, assignedAt: new Date() } });
  await setStatus(db, id, actorId, 'ASSIGNED');
  await notify(db, pickup.address.householdId, 'Collector assigned', 'A collector has been assigned to your pickup.');
}

export async function collectAction(db: Tx, actorId: string, id: string, target: 'ACCEPTED' | 'IN_PROGRESS' | 'MISSED' | 'COMPLETED', body: Input) {
  const pickup = await db.pickupBooking.findFirst({
    where: { id, assignment: { collectorId: actorId } },
    include: { address: { include: { household: { select: { qrIdentifier: true } } } } },
  });
  requireValue(pickup, 'Assigned pickup unavailable.', 404);
  transition(pickup.status, target);
  if (target === 'MISSED') {
    requireValue(pickup.scheduledAt <= new Date(), 'The appointment time has not arrived.', 409);
    await db.missedAppointment.create({ data: { pickupId: id, reason: field(body.reason, 'missed appointment reason', 500) } });
    await notify(db, pickup.address.householdId, 'Missed appointment reported', 'Your collector reported a missed appointment. An administrator will review the reason.');
  }
  if (target === 'COMPLETED') {
    requireValue(uuid(body.qrIdentifier) === pickup.address.household.qrIdentifier, 'This QR code belongs to a different household.', 409);
    const collectedAt = new Date();
    const maxKg = Number(process.env.MAX_WEIGHT_KG ?? 100);
    requireValue(Number.isFinite(maxKg) && maxKg > 0 && maxKg <= 1000, 'Invalid server weight limit.', 503);
    const weights = [];
    for (const kind of ['DRY', 'WET'] as const) {
      const kilograms = quantity(kind === 'DRY' ? body.dryKg : body.wetKg, maxKg);
      if (kilograms.isZero()) continue;
      requireValue(kind === 'DRY' ? pickup.dry : pickup.wet, 'Weight entered for an unbooked category.');
      const rate = await db.wastePointRate.findFirst({ where: { category: { kind }, effectiveAt: { lte: collectedAt } }, orderBy: { effectiveAt: 'desc' } });
      requireValue(rate, 'Configure the reward rate for ' + kind + ' first.', 409);
      weights.push({ kilograms, pointsPerKg: rate.pointsPerKg, categoryId: rate.categoryId, rateId: rate.id });
    }
    requireValue(weights.length, 'Enter a positive weight for at least one booked category.');
    const points = pointsFor(weights);
    const walletId = pickup.address.householdId;
    const collection = await db.collectionRecord.create({ data: { pickupId: id, collectedAt, weights: { create: weights.map(({ kilograms, categoryId, rateId }) => ({ kilograms, categoryId, rateId })) } } });
    await db.rewardTransaction.create({ data: { walletId, collectionId: collection.id, points, kind: 'COLLECTION_CREDIT' } });
    await db.rewardWallet.update({ where: { householdId: walletId }, data: { balance: { increment: points } } });
    await notify(db, walletId, 'Collection complete', 'Your collection earned ' + points + ' points.');
    await setStatus(db, id, actorId, target);
    await refreshProgress(db, walletId, monthDate(periodOf(collectedAt)));
    return;
  }
  await setStatus(db, id, actorId, target);
}

