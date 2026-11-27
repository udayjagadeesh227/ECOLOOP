import { prisma } from '../db/prisma.js';
import { type PickupStatus, Prisma } from '../generated/prisma/client.js';
import type { Profile } from './profiles.js';
import { currentAddress } from './operations.js';
import { slots } from './pickup-rules.js';

export async function workspace(user: Profile, filter: Prisma.PickupBookingWhereInput = {}, includeNotifications = true) {
  const admin = user.role === 'ADMIN';
  const household = user.role === 'HOUSEHOLD';
  const scope: Prisma.PickupBookingWhereInput = admin ? filter : household
    ? { address: { householdId: user.id } } : { assignment: { collectorId: user.id } };
  const [areas, bookings, people, rates, transactions, home, address, collector, notifications, pendingRedemptions] = await Promise.all([
    prisma.serviceArea.findMany({ where: admin ? {} : { active: true }, orderBy: { name: 'asc' } }),
    prisma.pickupBooking.findMany({ where: scope, orderBy: { scheduledAt: 'desc' }, include: {
      address: { include: { area: { select: { name: true } }, household: { select: { phone: true, user: { select: { name: true } } } } } },
      history: { select: { status: true, createdAt: true }, orderBy: { createdAt: 'asc' } },
      missed: { select: { reason: true } },
      assignment: { select: { collectorId: true, collector: { select: { user: { select: { name: true } } } }, collection: { select: {
        collectedAt: true, weights: { select: { kilograms: true, category: { select: { kind: true } }, rate: { select: { pointsPerKg: true } } } },
        rewardCredit: { select: { points: true } },
      } } } },
    } }),
    admin ? prisma.user.findMany({ where: { role: { in: ['HOUSEHOLD','COLLECTOR'] } }, select: { id: true, name: true, email: true, role: true, collector: { select: { serviceAreaId: true } } }, orderBy: { name: 'asc' } }) : [],
    admin ? prisma.wastePointRate.findMany({ where: { effectiveAt: { lte: new Date() } }, include: { category: true }, orderBy: { effectiveAt: 'desc' } }) : [],
    user.role !== 'COLLECTOR' ? prisma.rewardTransaction.findMany({ where: admin ? {} : { walletId: user.id }, include: { wallet: { select: { household: { select: { user: { select: { name: true } } } } } } }, orderBy: { createdAt: 'desc' } }) : [],
    household ? prisma.householdProfile.findUnique({ where: { userId: user.id }, select: { phone: true, qrIdentifier: true, streak: { select: {currentCount:true} }, wallet: { select: { balance: true } }, user: { select: { name: true, email: true } } } }) : null,
    household ? currentAddress(prisma, user.id) : null,
    user.role === 'COLLECTOR' ? prisma.collectorProfile.findUnique({ where: { userId: user.id }, select: { serviceArea: { select: { name: true } } } }) : null,
    household && includeNotifications ? prisma.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 5, select: { id: true, title: true, message: true, createdAt: true } }) : [],
    admin ? prisma.redemptionRequest.count({where:{status:'PENDING'}}) : 0,
  ]);
  const occupied = new Set(bookings.filter(p => p.status !== 'CANCELLED').map(p => p.scheduledAt.toISOString()));
  const available = (additional: boolean) => address ? slots(address.area, additional).filter(slot => !occupied.has(slot)) : [];
  const rescheduleSlots: Record<string,{regular:string[];extra:string[]}>={};
  if(household) for(const booking of bookings.filter(b=>b.status==='BOOKED' && b.address.areaId!==address?.areaId)){
    const original=areas.find(a=>a.id===booking.address.areaId);
    if(original && !rescheduleSlots[original.id]){
      const free=(additional:boolean)=>slots(original,additional).filter(s=>!occupied.has(s));
      rescheduleSlots[original.id]={regular:free(false),extra:free(true)};
    }
  }
  return { areas, bookings, people, rates, transactions, home, address, collector, notifications, pendingRedemptions,rescheduleSlots, regularSlots: available(false), extraSlots: available(true) };
}

export const statuses: PickupStatus[] = ['BOOKED','ASSIGNED','ACCEPTED','IN_PROGRESS','COMPLETED','MISSED','CANCELLED'];

