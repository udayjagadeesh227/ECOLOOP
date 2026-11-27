import { lazy, Suspense, useCallback, useState, type FormEvent, type ReactNode } from 'react';
const LocationPicker=lazy(()=>import('./PickupMap'));
const Scanner=lazy(()=>import('./Scanner').then(module=>({default:module.Scanner})));
import { SectionLink } from './ui';
import { dateTime, type Area, type Booking, type Mutate, type Workspace } from './workflow-types';

export function Form({ children, submit, label }: { children: ReactNode; submit: (data: FormData) => Promise<unknown>; label: string }) {
  const [busy, setBusy] = useState(false);
  async function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    try { await submit(data); } finally { setBusy(false); }
  }
  return <form className="workflow-form" onSubmit={run}><fieldset disabled={busy}>{children}
    <button className="button" type="submit">{busy ? 'Saving…' : label}</button></fieldset></form>;
}
export function AreaOptions({ areas }: { areas: Area[] }) {
  return <><option value="">Select area</option>{areas.filter(a => a.active).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</>;
}
export function Profile({ data, mutate }: { data: Workspace; mutate: Mutate }) {
  const { home, address } = data;
  const [map,setMap]=useState(false);
  return <Form label="Save profile" submit={f => mutate('/profile', {...Object.fromEntries(f),...(f.has('latitude')&&{latitude:Number(f.get('latitude')),longitude:Number(f.get('longitude'))})})}>
    <p>{home?.user.email}</p><button type="button" onClick={()=>setMap(!map)}>{map?'Close pickup map':'Set pickup location'}</button>
    {map&&<Suspense fallback={<p>Loading map…</p>}><LocationPicker/></Suspense>}
    <label>Household name<input name="name" autoComplete="name" maxLength={100} required defaultValue={home?.user.name} /></label>
    <label>Contact number<input type="tel" name="phone" autoComplete="tel" maxLength={20} required defaultValue={home?.phone ?? ''} /></label>
    <label>Street address<input name="line1" autoComplete="address-line1" maxLength={250} required defaultValue={address?.line1} /></label>
    <label>City<input name="city" autoComplete="address-level2" required defaultValue={address?.city} /></label>
    <label>Postal code<input name="postalCode" autoComplete="postal-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required defaultValue={address?.postalCode} /></label>
    <label>Service area<select name="areaId" required defaultValue={address?.areaId}><AreaOptions areas={data.areas}/></select></label>
  </Form>;
}
export function ScheduleForm({ data, mutate, booking }: { data: Workspace; mutate: Mutate; booking?: Booking }) {
  const [extra, setExtra] = useState(booking?.additional ?? false);
  const address=booking?.address ?? data.address;
  const original=booking&&booking.address.areaId!==data.address?.areaId;
  const options = original ? (data.rescheduleSlots?.[booking.address.areaId]?.[extra?'extra':'regular']??[]) : extra ? data.extraSlots : data.regularSlots;
  if (!address) return <section className="panel"><h2>Add your pickup address</h2>
    <p>Your address and service area determine which pickup slots are available.</p>
    <SectionLink section="Profile">Complete your profile</SectionLink></section>;
  return <Form label={booking ? 'Confirm reschedule' : 'Confirm pickup'} submit={f => mutate(booking ? '/pickups/' + booking.id + '/reschedule' : '/pickups', {
    additional: extra, scheduledAt: f.get('slot'), dry: f.get('waste') !== 'WET', wet: f.get('waste') !== 'DRY',
  })}>
    <p><strong>Pickup address</strong><br/>{address.line1}, {address.city} {address.postalCode}</p>
    <label>Pickup type<select value={extra ? 'extra' : 'regular'} onChange={e => setExtra(e.target.value === 'extra')}>
      <option value="regular">Regular · alternate days</option><option value="extra">Additional pickup</option></select></label>
    <label>Waste categories<select name="waste" defaultValue={!booking || booking.dry && booking.wet ? 'BOTH' : booking.dry ? 'DRY' : 'WET'}>
      <option value="BOTH">Dry and wet</option><option>DRY</option><option>WET</option></select></label>
    <label>Available pickup slot<select name="slot" required key={String(extra)} defaultValue=""><option value="">{options.length ? 'Choose date and time' : 'No available slots'}</option>
      {options.map(slot => <option key={slot} value={slot}>{dateTime(slot)}</option>)}</select></label>
  </Form>;
}
export function CollectionForm({ booking, mutate }: { booking: Booking; mutate: Mutate }) {
  const [scan, setScan] = useState(false);
  const [qr, setQr] = useState('');
  const scanned = useCallback((text: string) => { setQr(text); setScan(false); }, []);
  return <Form label="Complete collection" submit={f => mutate('/pickups/' + booking.id + '/complete', {
    qrIdentifier: qr.trim(), dryKg: f.get('dryKg') ?? '0', wetKg: f.get('wetKg') ?? '0',
  })}>
    {scan ? <Suspense fallback={<p role="status">Loading camera…</p>}><Scanner onScan={scanned} close={() => setScan(false)}/></Suspense> : <button type="button" onClick={() => setScan(true)}>Scan household QR</button>}
    <label>Household QR identifier<input required autoCapitalize="none" spellCheck={false} value={qr} onChange={e => setQr(e.target.value)} placeholder="Scan or enter identifier" /></label>
    {(['dry','wet'] as const).filter(kind => booking[kind]).map(kind => <label key={kind}>{kind === 'dry' ? 'Dry' : 'Wet'} waste (kg)
      <input type="number" inputMode="decimal" min="0" step="0.001" required defaultValue="0" name={kind + 'Kg'}/></label>)}
  </Form>;
}
export function AreaForm({ area, mutate }: { area?: Area; mutate: Mutate }) {
  return <Form label={area ? 'Save area' : 'Create area'} submit={f => mutate('/areas', { ...Object.fromEntries(f), id: area?.id, active: f.has('active') })}>
    <label>Area name<input name="name" required defaultValue={area?.name}/></label>
    <label>Regular schedule starts on<input name="scheduleAnchor" type="date" required defaultValue={area?.scheduleAnchor.slice(0,10) ?? '2026-01-01'}/></label>
    <label>Morning slot (IST)<input name="morningTime" type="time" required max="11:59" defaultValue={area?.morningTime ?? '08:00'}/></label>
    <label>Evening slot (IST)<input name="eveningTime" type="time" required min="12:00" defaultValue={area?.eveningTime ?? '17:00'}/></label>
    <label><input name="active" type="checkbox" defaultChecked={area?.active ?? true}/> Available for booking</label>
  </Form>;
}

