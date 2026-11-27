import type { Tx } from './gamification.js';

export async function upcomingReminders(db: Tx, now = new Date()) {
  const bookings = await db.pickupBooking.findMany({ where: { scheduledAt: { gt:now, lte:new Date(+now+86400000) },
    status: { in: ['BOOKED','ASSIGNED','ACCEPTED'] } }, select: { id:true, scheduledAt:true, address:{select:{householdId:true}} } });
  let sent = 0;
  for (let offset = 0; offset < bookings.length; offset += 500) {
    const data = bookings.slice(offset, offset + 500).map(booking => ({
      userId: booking.address.householdId,
      title: 'Upcoming pickup',
      message: booking.scheduledAt.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST',
      eventKey: 'reminder:' + booking.id + ':' + booking.scheduledAt.toISOString(),
    }));
    sent += (await db.notification.createMany({ data, skipDuplicates: true })).count;
  }
  return sent;
}
