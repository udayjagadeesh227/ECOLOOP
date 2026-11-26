import { notify, type Tx } from './gamification.js';

export async function upcomingReminders(db: Tx, now = new Date()) {
  const bookings = await db.pickupBooking.findMany({ where: { scheduledAt: { gt:now, lte:new Date(+now+86400000) },
    status: { in: ['BOOKED','ASSIGNED','ACCEPTED'] } }, select: { id:true, scheduledAt:true, address:{select:{householdId:true}} } });
  let sent = 0;
  for (const booking of bookings) {
    const result = await notify(db,booking.address.householdId,'Upcoming pickup',
      booking.scheduledAt.toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}) + ' IST',
      'reminder:' + booking.id + ':' + booking.scheduledAt.toISOString());
    sent += result.count;
  }
  return sent;
}
