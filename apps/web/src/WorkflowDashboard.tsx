import { DashboardLayout, navigation } from './DashboardLayout';
import { Badge, DataTable, Empty } from './ui';
import { Records, Ledger, Overview, People, openBooking as open } from './WorkspaceOverview';
import { Benefits, householdBenefits, adminBenefits } from './Benefits';
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
const Tracking=lazy(()=>import('./Tracking'));
import { useSearchParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { api, type Role } from './auth';
import { AreaForm, CollectionForm, Form, Profile, ScheduleForm } from './WorkflowForms';
import { dateTime, type Booking, type Mutate, type Workspace } from './workflow-types';

function Bookings({ rows, role, data, mutate }: { rows: Booking[]; role: Role; data: Workspace; mutate: Mutate }) {
  if (!rows.length) return <Empty>No matching pickups.</Empty>;
  return <div className="record-list">{rows.map(b => {
    const path = '/pickups/' + b.id;
    const future = new Date(b.scheduledAt).getTime() > Date.now();
    const editable = ['BOOKED','ASSIGNED'].includes(b.status);
    return <article className="card" key={b.id}>
      <Badge status={b.status}/><h3>{dateTime(b.scheduledAt)}</h3>
      <p>{b.additional ? 'Additional' : 'Regular'} pickup · {[b.dry && 'Dry', b.wet && 'Wet'].filter(Boolean).join(' + ')}</p>
      <p>{b.address.household.user.name} · {b.address.line1}, {b.address.city} {b.address.postalCode} · {b.address.area.name}</p>
      {role !== 'HOUSEHOLD' && <p>{b.address.household.phone}</p>}
      {b.assignment && <p>Collector · {b.assignment.collector.user.name}</p>}{b.missed && <p>Missed appointment · {b.missed.reason}</p>}
      <details><summary>Status history</summary>{b.history.map((h,i) => <p key={i}>{dateTime(h.createdAt)} · {h.status}</p>)}</details>
      {role === 'HOUSEHOLD' && editable && future && <>
        {b.status === 'BOOKED' && <details><summary>Reschedule</summary><ScheduleForm data={data} booking={b} mutate={mutate}/></details>}
        <button onClick={() => { if (window.confirm('Cancel this pickup?')) void mutate(path + '/cancel'); }}>Cancel pickup</button></>}
      {role === 'ADMIN' && editable && <Form label={b.assignment ? 'Reassign' : 'Assign collector'} submit={async f => {
        if (b.assignment && !window.confirm('Update the collector assigned to this pickup?')) return;
        await mutate(path + '/assign', Object.fromEntries(f));
      }}>
        <label>Collector in this service area<select required name="collectorId" defaultValue={b.assignment?.collectorId ?? ''}>
          <option value="">Choose collector</option>{data.people.filter(p => p.collector?.serviceAreaId === b.address.areaId).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label></Form>}
      {role === 'COLLECTOR' && b.status === 'ASSIGNED' && <button onClick={() => void mutate(path + '/accept')}>Accept pickup</button>}
      {role === 'COLLECTOR' && b.status === 'ACCEPTED' && <button onClick={() => void mutate(path + '/start')}>Start pickup</button>}
      {role === 'COLLECTOR' && b.status === 'IN_PROGRESS' && <><CollectionForm booking={b} mutate={mutate}/>
        {!future && <details><summary>Mark appointment missed</summary><Form label="Confirm missed appointment" submit={f => mutate(path + '/missed', Object.fromEntries(f))}>
          <label>Reason<input required maxLength={500} name="reason"/></label></Form></details>}</>}
    </article>;
  })}</div>;
}
function Sections({ section, role, data, mutate }: { section: string; role: Role; data: Workspace; mutate: Mutate }) {
  switch (section) {
    case 'Overview': return <Overview data={data} role={role}/>;
    case 'Profile': return <Profile data={data} mutate={mutate}/>;
    case 'Schedule pickup': return <ScheduleForm data={data} mutate={mutate}/>;
    case 'My QR code': return data.home && <div className="card qr-card"><QRCodeSVG value={data.home.qrIdentifier} size={224} marginSize={4} title="Household collection QR code"/>
      <p>Show this code at pickup. Your collector can also enter the identifier.</p><code>{data.home.qrIdentifier}</code></div>;
    case 'Collection history': case 'Collection records': return <Records bookings={data.bookings}/>;

    case 'Reward wallet': case 'Reward transactions': return <Ledger data={data}/>;
    case 'Service areas': return <><details><summary>Create service area</summary><AreaForm mutate={mutate}/></details>{!data.areas.length && <Empty/>}
      {data.areas.map(a => <details className="card" key={a.id}><summary>{a.name} · {a.active ? 'Active' : 'Inactive'}</summary><AreaForm area={a} mutate={mutate}/></details>)}</>;
    case 'Waste reward rates': return <><Form label="Set new rate" submit={f => mutate('/rates', Object.fromEntries(f))}>
      <label>Waste category<select name="kind"><option>DRY</option><option>WET</option></select></label>
      <label>Points per kg<input required name="pointsPerKg" type="number" min="0" max="1000" step="0.001"/></label></Form>
      <h2>Rate history</h2>{data.rates.length ? <DataTable caption="Rate history" headings={['Category', 'Points per kg', 'Effective from']}
        rows={data.rates.map(r => ({id:r.id, cells:[r.category.kind,r.pointsPerKg,dateTime(r.effectiveAt)]}))}/> : <Empty/>}</>;
    case 'Collectors': return <><details className="card"><summary>Add Collector</summary><Form label="Create collector" submit={f=>mutate('/collectors',Object.fromEntries(f))}>
      <label>Full name<input name="name" required/></label><label>Email address<input name="email" type="email" required/></label>
      <label>Phone number<input name="phone" type="tel" required/></label><label>Service area<select name="areaId" required><option value="">Choose area</option>{data.areas.filter(a=>a.active).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
      <label>Set collector password<input type="password" autoComplete="new-password" name="password" required minLength={14} maxLength={72}/></label>
      <p>Verify email ownership and deliver the password privately. No setup email is sent.</p></Form></details><People data={data} section={section} mutate={mutate}/></>;
    case 'Households': return <People data={data} section={section} mutate={mutate}/>;
    case 'My bookings': return <><h3>Upcoming</h3><Bookings rows={data.bookings.filter(p => open(p) && +new Date(p.scheduledAt) > Date.now()).reverse()} role={role} data={data} mutate={mutate}/>
      <h3>Previous and closed</h3><Bookings rows={data.bookings.filter(p => !open(p) || +new Date(p.scheduledAt) <= Date.now())} role={role} data={data} mutate={mutate}/></>;
    default: return <Bookings rows={data.bookings.filter(b => section === 'Scan and record' ? b.status === 'IN_PROGRESS' : section === 'Assigned pickups' ? open(b) : true)} role={role} data={data} mutate={mutate}/>;
  }
}
export function WorkflowDashboard({ role, token, name, brand, logout }: {role: Role; token: string; name: string; brand: ReactNode; logout: ReactNode}) {
  const [query] = useSearchParams();
  const sections = navigation[role];
  const section = sections.find(s => s === query.get('section')) ?? 'Overview';
  const [revision, refresh] = useState(0);
  const [data, setData] = useState<Workspace>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [filters, setFilters] = useState({ status: '', date: '', areaId: '' });
  const filter = section === 'Pickup management' ? '?' + new URLSearchParams(filters) : '';
  const root = '/' + role.toLowerCase();
  useEffect(() => {
    const controller = new AbortController();
    setData(undefined); setError('');
    void api<Workspace>(root + '/workspace' + filter, token, controller.signal).then(result => {
      if (!controller.signal.aborted) setData(result);
    }).catch((err: Error) => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [root, filter, token, revision]);
  const pending = useRef(false);
  const [saving, setSaving] = useState(false);
  const mutate: Mutate = async (path, body = {}) => {
    if (pending.current) return false;
    const confirmation = path.endsWith('/complete') ? 'Complete this collection and credit the household wallet?' :
      path.endsWith('/missed') ? 'Mark this appointment as missed?' :
      path === '/rates' ? 'Apply this rate to future collections?' :
      path === '/areas' && body.active === false ? 'Save this area as inactive?' : undefined;
    if (confirmation && !window.confirm(confirmation)) return false;
    pending.current = true; setSaving(true);
    setError(''); setNotice('');
    try {
      const res = await fetch('/api' + root + path, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (!res.ok) throw new Error((await res.json()).message ?? 'Request failed.');
      setNotice(path.endsWith('/complete') ? 'Collection completed and wallet updated.' : path === '/pickups' ? 'Pickup booked.' : 'Changes saved.'); refresh(n => n + 1); return true;
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Request failed.'); return false; } finally { pending.current = false; setSaving(false); }
  };
  return <DashboardLayout role={role} section={section} name={data?.home?.user.name ?? name} brand={brand} logout={logout}
    onNavigate={() => { setNotice(''); setError(''); if (!data) refresh(n => n + 1); }}
    onRefresh={() => { setNotice(''); refresh(n => n + 1); }}>
      {error && <p className="error" role="alert">{error}</p>}{notice && <p className="notice" role="status">{notice}</p>}
      {section === 'Pickup management' && <div className="filters"><label>Status<select value={filters.status} onChange={e => setFilters({...filters,status:e.target.value})}>
        <option value="">All statuses</option>{['BOOKED','ASSIGNED','ACCEPTED','IN_PROGRESS','COMPLETED','CANCELLED','MISSED'].map(s => <option key={s}>{s}</option>)}</select></label>
        <label>Date (IST)<input type="date" value={filters.date} onChange={e => setFilters({...filters,date:e.target.value})}/></label>
        <label>Area<select value={filters.areaId} onChange={e => setFilters({...filters,areaId:e.target.value})}><option value="">All areas</option>{data?.areas.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label></div>}
      {data ? <fieldset className="section-body" disabled={saving} aria-label={section}>
        {['Track My Collector','Pickup Navigation','Live Collector Tracking'].includes(section) ? <Suspense fallback={<p>Loading map…</p>}><Tracking role={role} token={token} data={data}/></Suspense> : householdBenefits.includes(section) || adminBenefits.includes(section)
          ? <Benefits key={section} section={section} role={role} token={token} mutate={mutate} balance={data.home?.wallet?.balance ?? 0}/>
          : <Sections key={section} section={section} role={role} data={data} mutate={mutate}/>}
      </fieldset> : !error && <p role="status">Loading workspace…</p>}
    </DashboardLayout>;
}

