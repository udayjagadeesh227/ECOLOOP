import { useEffect, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { api, type Role } from './auth';
import { AreaForm, AreaOptions, CollectionForm, Form, Profile, ScheduleForm } from './WorkflowForms';
import { dateTime, type Booking, type Mutate, type Workspace } from './workflow-types';

const navigation = {
  HOUSEHOLD: ['Overview','Schedule pickup','My bookings','My QR code','Collection history','Reward wallet','Profile'],
  COLLECTOR: ['Overview','Assigned pickups','Scan and record','Collection history'],
  ADMIN: ['Overview','Households','Collectors','Service areas','Pickup management','Waste reward rates','Collection records','Reward transactions'],
};
const roleNames = { HOUSEHOLD: 'Household', COLLECTOR: 'Collector', ADMIN: 'Administrator' };
const open = (p: Booking) => !['COMPLETED','MISSED','CANCELLED'].includes(p.status);
function Empty({ children }: { children?: ReactNode }) {
  return <p className="empty">{children ?? 'No records yet.'}</p>;
}
function RecordList({ bookings }: { bookings: Booking[] }) {
  const collected = bookings.filter(b => b.assignment?.collection).sort((a,b) => b.assignment!.collection!.collectedAt.localeCompare(a.assignment!.collection!.collectedAt));
  return collected.length ? <div className="record-list">{collected.map(b => {
    const record = b.assignment!.collection!;
    return <article key={b.id} className="card"><h3>{b.address.household.user.name}</h3><p>{dateTime(record.collectedAt)}</p>
      {record.weights.map(w => <p key={w.category.kind}>{w.category.kind} · {w.kilograms} kg at {w.rate.pointsPerKg} pts/kg</p>)}
      <strong>{record.rewardCredit?.points ?? 0} points earned</strong></article>;
  })}</div> : <Empty>No completed collections yet.</Empty>;
}
function Overview({ data, role }: { data: Workspace; role: Role }) {
  const upcoming = data.bookings.filter(open).filter(b => +new Date(b.scheduledAt) >= Date.now()).reverse()[0];
  const totals = { DRY: 0, WET: 0 };
  for (const b of data.bookings) for (const w of b.assignment?.collection?.weights ?? []) {
    totals[w.category.kind as keyof typeof totals] += Math.round(Number(w.kilograms) * 1000);
  }
  const metrics = role === 'HOUSEHOLD' ? [
    ['Wallet balance', data.home?.wallet?.balance ?? 0], ['Lifetime points earned', data.transactions.filter(t => t.kind === 'COLLECTION_CREDIT').reduce((a,t) => a + t.points, 0)],
    ['Dry waste collected', totals.DRY / 1000 + ' kg'], ['Wet waste collected', totals.WET / 1000 + ' kg'],
  ] : [['Open pickups', data.bookings.filter(open).length], ['Completed collections', data.bookings.filter(p => p.status === 'COMPLETED').length]];
  return <><div className="cards">{metrics.map(([label,value]) => <article key={label} className="card"><h3>{label}</h3><p>{value}</p></article>)}</div>
    <h2>Next pickup</h2>{upcoming ? <p>{dateTime(upcoming.scheduledAt)} · {upcoming.status}</p> : <Empty>No upcoming pickups.</Empty>}
    {role === 'COLLECTOR' && <p>Service area · {data.collector?.serviceArea?.name ?? 'Unassigned'}</p>}
    {data.notifications.length > 0 && <section><h2>Recent notifications</h2>{data.notifications.map(n => <p key={n.id}><strong>{n.title}</strong> · {n.message} · {dateTime(n.createdAt)}</p>)}</section>}
    <h2>Collection history</h2><RecordList bookings={data.bookings}/></>;
}
function Bookings({ rows, role, data, mutate }: { rows: Booking[]; role: Role; data: Workspace; mutate: Mutate }) {
  if (!rows.length) return <Empty>No matching pickups.</Empty>;
  return <div className="record-list">{rows.map(b => {
    const path = '/pickups/' + b.id;
    const future = new Date(b.scheduledAt).getTime() > Date.now();
    const editable = ['BOOKED','ASSIGNED'].includes(b.status);
    return <article className="card" key={b.id}>
      <strong className="status-tag">{b.status.replace('_',' ')}</strong><h3>{dateTime(b.scheduledAt)}</h3>
      <p>{b.additional ? 'Additional' : 'Regular'} pickup · {[b.dry && 'Dry', b.wet && 'Wet'].filter(Boolean).join(' + ')}</p>
      <p>{b.address.household.user.name} · {b.address.line1}, {b.address.city} {b.address.postalCode} · {b.address.area.name}</p>
      {role !== 'HOUSEHOLD' && <p>{b.address.household.phone}</p>}
      {b.assignment && <p>Collector · {b.assignment.collector.user.name}</p>}{b.missed && <p>Missed appointment · {b.missed.reason}</p>}
      <details><summary>Status history</summary>{b.history.map((h,i) => <p key={i}>{dateTime(h.createdAt)} · {h.status}</p>)}</details>
      {role === 'HOUSEHOLD' && editable && future && <>
        {b.status === 'BOOKED' && <details><summary>Reschedule</summary><ScheduleForm data={data} booking={b} mutate={mutate}/></details>}
        <button onClick={() => { if (window.confirm('Cancel this pickup?')) void mutate(path + '/cancel'); }}>Cancel pickup</button></>}
      {role === 'ADMIN' && editable && <Form label={b.assignment ? 'Reassign' : 'Assign collector'} submit={f => mutate(path + '/assign', Object.fromEntries(f))}>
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
    case 'Collection history': case 'Collection records': return <RecordList bookings={data.bookings}/>;
    case 'Reward wallet': case 'Reward transactions': return <>{data.home && <h3>Available · {data.home.wallet?.balance ?? 0} points</h3>}
      {data.transactions.length ? data.transactions.map(t => <article className="card" key={t.id}><strong>{t.points} points</strong> · {t.kind.replaceAll('_',' ').toLowerCase()}
        <p>{dateTime(t.createdAt)} · {t.wallet.household.user.name}</p></article>) : <Empty>No reward transactions yet.</Empty>}</>;
    case 'Service areas': return <><details><summary>Create service area</summary><AreaForm mutate={mutate}/></details>{!data.areas.length && <Empty/>}
      {data.areas.map(a => <details className="card" key={a.id}><summary>{a.name} · {a.active ? 'Active' : 'Inactive'}</summary><AreaForm area={a} mutate={mutate}/></details>)}</>;
    case 'Waste reward rates': return <><Form label="Set new rate" submit={f => mutate('/rates', Object.fromEntries(f))}>
      <label>Waste category<select name="kind"><option>DRY</option><option>WET</option></select></label>
      <label>Points per kg<input required name="pointsPerKg" type="number" min="0" max="1000" step="0.001"/></label></Form>
      <h3>Rate history · newest first</h3>{data.rates.length ? data.rates.map(r => <p key={r.id}>{r.category.kind} · {r.pointsPerKg} pts/kg · {dateTime(r.effectiveAt)}</p>) : <Empty/>}</>;
    case 'Households': case 'Collectors': {
      const people = data.people.filter(p => p.role === (section === 'Households' ? 'HOUSEHOLD' : 'COLLECTOR'));
      return people.length ? people.map(p => <article className="card" key={p.id}><h3>{p.name}</h3><p>{p.email}</p>
        {section === 'Collectors' && <Form label="Save collector area" submit={f => mutate('/collectors/' + p.id + '/area', Object.fromEntries(f))}>
          <label>Service area<select required name="areaId" defaultValue={p.collector?.serviceAreaId ?? ''}><AreaOptions areas={data.areas}/></select></label></Form>}</article>) : <Empty/>;
    }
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
  const mutate: Mutate = async (path, body = {}) => {
    setError(''); setNotice('');
    try {
      const res = await fetch('/api' + root + path, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (!res.ok) throw new Error((await res.json()).message ?? 'Request failed.');
      setNotice('Saved.'); refresh(n => n + 1); return true;
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Request failed.'); return false; }
  };
  return <div className="dashboard"><aside className="sidebar">{brand}<nav aria-label="Dashboard">{sections.map(s =>
    <Link to={{ search: new URLSearchParams({ section: s }).toString() }} key={s} className={s === section ? 'active' : ''} aria-current={s === section ? 'page' : undefined}
      onClick={() => { setNotice(''); setError(''); if (!data) refresh(n => n + 1); }}>{s}</Link>)}</nav>{logout}</aside>
    <main className="dashboard-main flow"><header><p>{roleNames[role]} dashboard · {data?.home?.user.name ?? name}</p><h1>{section}</h1>
      <button onClick={() => { setNotice(''); refresh(n => n + 1); }}>Refresh</button></header>
      {error && <p className="error" role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
      {section === 'Pickup management' && <div className="filters"><label>Status<select value={filters.status} onChange={e => setFilters({...filters,status:e.target.value})}>
        <option value="">All statuses</option>{['BOOKED','ASSIGNED','ACCEPTED','IN_PROGRESS','COMPLETED','CANCELLED','MISSED'].map(s => <option key={s}>{s}</option>)}</select></label>
        <label>Date (IST)<input type="date" value={filters.date} onChange={e => setFilters({...filters,date:e.target.value})}/></label>
        <label>Area<select value={filters.areaId} onChange={e => setFilters({...filters,areaId:e.target.value})}><option value="">All areas</option>{data?.areas.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label></div>}
      {data ? <Sections key={section} section={section} role={role} data={data} mutate={mutate}/> : !error && <p role="status">Loading workspace…</p>}
    </main></div>;
}

