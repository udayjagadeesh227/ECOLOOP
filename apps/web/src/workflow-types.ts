export type Area = { id: string; name: string; active: boolean; scheduleAnchor: string; morningTime: string; eveningTime: string };
export type Address = { areaId: string; line1: string; city: string; postalCode: string };
export type Booking = {
  id: string; status: string; scheduledAt: string; dry: boolean; wet: boolean; additional: boolean;
  address: Address & { area: { name: string }; household: { phone: string | null; user: { name: string } } };
  history: {status: string; createdAt: string}[]; missed: {reason: string} | null;
  assignment: {collectorId: string; collector: {user: {name: string}}; collection: {
    collectedAt: string; rewardCredit: { points: number }; weights: {kilograms: string; category: {kind: string}; rate: {pointsPerKg: string}}[];
  } | null} | null;
};
export type Workspace = {
  rescheduleSlots?: Record<string,{regular:string[];extra:string[]}>;
  pendingRedemptions: number;
  collector: {serviceArea: {name: string} | null} | null;
  notifications: {id: string; title: string; message: string; createdAt: string}[];
  areas: Area[]; bookings: Booking[]; regularSlots: string[]; extraSlots: string[];
  people: {id: string; role: string; name: string; email: string; collector: {serviceAreaId: string | null} | null}[];
  transactions: {id: string; points: number; kind: string; createdAt: string; wallet: {household: {user: {name: string}}}}[];
  rates: {id: string; effectiveAt: string; pointsPerKg: string; category: {kind: string}}[];
  home: {phone: string | null; qrIdentifier: string; wallet: {balance: number}; streak:{currentCount:number}|null; user: {name: string; email: string}} | null;
  address: Address | null;
};
export type Mutate = (path: string, body?: Record<string, unknown>) => Promise<boolean>;
export const dateTime = (value: string) => new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short',
}).format(new Date(value)) + ' IST';

