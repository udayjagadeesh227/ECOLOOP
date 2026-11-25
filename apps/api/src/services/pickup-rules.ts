import { Prisma, type PickupStatus } from '../generated/prisma/client.js';
import { HttpError } from '../http.js';

export function requireValue(condition: unknown, message: string, status = 400): asserts condition {
  if (!condition) throw new HttpError(status, message);
}
export function field(value: unknown, label: string, limit = 100) {
  requireValue(typeof value === 'string' && value.trim() && value.trim().length <= limit, 'Enter a valid ' + label + '.');
  return value.trim();
}
export function uuid(value: unknown) {
  requireValue(typeof value === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value), 'Invalid identifier.');
  return value.toLowerCase();
}
export function quantity(value: unknown, max: number) {
  requireValue((typeof value === 'string' || typeof value === 'number') && /^\d{1,7}(\.\d{1,3})?$/.test(String(value)), 'Enter a non-negative number with up to three decimal places.');
  const decimal = new Prisma.Decimal(String(value));
  requireValue(decimal.lte(max), 'Value exceeds the limit of ' + max + '.');
  return decimal;
}
export function pointsFor(items: { kilograms: Prisma.Decimal; pointsPerKg: Prisma.Decimal }[]) {
  return items.reduce((sum, row) => sum.plus(row.kilograms.times(row.pointsPerKg)), new Prisma.Decimal(0)).floor().toNumber();
}

export function transition(from: PickupStatus, to: PickupStatus) {
  const allowed: Record<PickupStatus, PickupStatus[]> = {
    BOOKED: ['BOOKED', 'CANCELLED', 'ASSIGNED'], ASSIGNED: ['ASSIGNED', 'ACCEPTED', 'CANCELLED'],
    ACCEPTED: ['IN_PROGRESS'], IN_PROGRESS: ['COMPLETED', 'MISSED'],
    MISSED: [], CANCELLED: [], COMPLETED: [],
  };
  requireValue(allowed[from].includes(to), 'This action is unavailable for a pickup that is ' + from.toLowerCase() + '.', 409);
}

export type Schedule = { scheduleAnchor: Date; morningTime: string; eveningTime: string; active: boolean };
export function slots(area: Schedule, additional: boolean, now = new Date()) {
  if (!area.active) return [];
  const day = 86400000;
  const localMidnight = Math.floor((now.getTime() + 19800000) / day) * day;
  const options: string[] = [];
  for (let offset = 0; offset < 30; offset++) {
    const localDay = localMidnight + offset * day;
    if (!additional && (localDay - area.scheduleAnchor.getTime()) % (2 * day) !== 0) continue;
    const date = new Date(localDay).toISOString().slice(0, 10);
    for (const time of [area.morningTime, area.eveningTime]) {
      const slot = new Date(date + 'T' + time + ':00+05:30');
      if (slot > now) options.push(slot.toISOString());
    }
  }
  return options;
}

