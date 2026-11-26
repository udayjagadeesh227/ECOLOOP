import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Bell, CalendarDays, CircleCheck, ClipboardList, Coins, Droplets, House, Package, Recycle, Search, Truck, Wallet } from 'lucide-react';
import type { Role } from './auth';
import { Badge, DataTable, Empty, Metric, SectionLink } from './ui';
import { AreaOptions, Form } from './WorkflowForms';
import { dateTime, type Booking, type Mutate, type Workspace } from './workflow-types';

export const openBooking = (p: Booking) => !['COMPLETED','MISSED','CANCELLED'].includes(p.status);
export function Records({bookings,limit}: {bookings: Booking[]; limit?: number}) {
  const sorted = bookings.filter(b=>b.assignment?.collection).sort((a,b)=>b.assignment!.collection!.collectedAt.localeCompare(a.assignment!.collection!.collectedAt));
  if (!sorted.length) return <Empty>Completed collections will appear here.</Empty>;
  return <DataTable caption="Completed collections" headings={['Household','Collected','Waste recorded','Points']} rows={sorted.slice(0,limit).map(b=>{
    const r=b.assignment!.collection!;
    return { id: b.id, cells: [b.address.household.user.name, dateTime(r.collectedAt),
      r.weights.map(w=><div key={w.category.kind}>{w.category.kind.toLowerCase()} · {w.kilograms} kg <small>at {w.rate.pointsPerKg} pts/kg</small></div>),
      r.rewardCredit?.points ?? 0] };
  })}/>;
}
export function Notifications({data}: {data: Workspace}) {
  return data.notifications.length ? <ul className="notification-list">{data.notifications.map(n=><li key={n.id}><span className="icon-tile"><Bell size={18}/></span><div><h3>{n.title}</h3><p>{n.message}</p><small>{dateTime(n.createdAt)}</small></div></li>)}</ul> : <Empty>Collection updates will appear here.</Empty>;
}
export function People({data, section, mutate}: {data:Workspace;section:string;mutate:Mutate}) {
  const [term,setTerm]=useState('');
  const collector=section==='Collectors';
  const rows=data.people.filter(p=>p.role===(collector?'COLLECTOR':'HOUSEHOLD') && (p.name+' '+p.email).toLowerCase().includes(term.trim().toLowerCase()));
  return <><label className="search-field"><Search size={17}/><input aria-label={'Search '+section.toLowerCase()} type="search" placeholder="Search name or email" value={term} onChange={e=>setTerm(e.target.value)}/></label>
    {rows.length ? <DataTable caption={section} headings={collector?['Collector','Email','Service area']:['Household','Email']} rows={rows.map(p => {
      const areaForm = <Form label="Save area" submit={f=>mutate('/collectors/'+p.id+'/area',Object.fromEntries(f))}><label className="sr-only" htmlFor={'area-'+p.id}>Service area for {p.name}</label>
        <select id={'area-'+p.id} required name="areaId" defaultValue={p.collector?.serviceAreaId ?? ''}><AreaOptions areas={data.areas}/></select></Form>;
      return {id:p.id, cells:collector ? [p.name, p.email, areaForm] : [p.name, p.email]};
    })}/> : <Empty>{term?'No matches. Try another name or email.':'No registered '+section.toLowerCase()+' yet.'}</Empty>}</>;
}
export function Ledger({data}: {data:Workspace}) {
  return <>{data.home && <div className="wallet-summary"><Wallet size={22}/><div>Available balance<strong>{data.home.wallet?.balance ?? 0} points</strong></div></div>}
    {data.transactions.length ? <DataTable caption="Reward transactions" headings={['Household','Transaction','Recorded','Points']}
      rows={data.transactions.map(t=>({id:t.id,cells:[t.wallet.household.user.name, t.kind.replaceAll('_',' ').toLowerCase(), dateTime(t.createdAt), t.points]}))}/> :
      <Empty>Your reward transactions will appear after a collection.</Empty>}</>;
}
export function Overview({data,role}: {data:Workspace;role:Role}) {
  const upcoming=data.bookings.filter(openBooking).filter(b=>Date.parse(b.scheduledAt)>=Date.now()).sort((a,b)=>a.scheduledAt.localeCompare(b.scheduledAt))[0];
  const totals={DRY:0,WET:0};
  for(const b of data.bookings) for(const w of b.assignment?.collection?.weights ?? []) totals[w.category.kind as keyof typeof totals]+=Math.round(Number(w.kilograms)*1000);
  const earned=data.transactions.filter(t=>['COLLECTION_CREDIT','DRY_BONUS','WET_BONUS'].includes(t.kind)).reduce((sum,t)=>sum+t.points,0);
  const completed=data.bookings.filter(b=>b.status==='COMPLETED').length;
  const active=data.bookings.filter(b=>['IN_PROGRESS','ACCEPTED'].includes(b.status)).length;
  return <><div className="metrics">{role==='HOUSEHOLD' ? <>
    <Metric icon={Wallet} label="Reward wallet" value={(data.home?.wallet?.balance ?? 0)+' pts'}/><Metric icon={Coins} label="Total points earned" value={earned}/>
    <Metric icon={Package} label="Dry waste collected" value={totals.DRY/1000+' kg'}/><Metric icon={Droplets} label="Wet waste collected" value={totals.WET/1000+' kg'}/></> :
    role==='COLLECTOR' ? <><Metric icon={Truck} label="Total assigned" value={data.bookings.length}/><Metric icon={ClipboardList} label="Pending acceptance" value={data.bookings.filter(b=>b.status==='ASSIGNED').length}/>
      <Metric icon={Recycle} label="Active pickups" value={active}/><Metric icon={CircleCheck} label="Completed pickups" value={completed}/></> :
    <><Metric icon={House} label="Registered households" value={data.people.filter(p=>p.role==='HOUSEHOLD').length}/><Metric icon={Truck} label="Registered collectors" value={data.people.filter(p=>p.role==='COLLECTOR').length}/>
      <Metric icon={Recycle} label="Total collected" value={(totals.DRY+totals.WET)/1000+' kg'}/><Metric icon={Coins} label="Points issued" value={earned}/></>}</div>
    {role==='HOUSEHOLD' && <div className="benefit-summary">Current streak · {data.home?.streak?.currentCount ?? 0} regular pickups <SectionLink section="Monthly targets">View monthly progress</SectionLink></div>}
    {role==='ADMIN' && <div className="benefit-summary">{data.pendingRedemptions} redemption requests awaiting review <SectionLink section="Redemption requests">Review requests</SectionLink></div>}
    <div className="overview-grid"><section className="panel"><div className="section-heading"><h2>{role==='ADMIN'?'Pickup management':'Upcoming pickup'}</h2><CalendarDays size={18}/></div>
    {role==='ADMIN' && <p>{data.bookings.filter(openBooking).length} open · {completed} completed · {data.bookings.length} total</p>}
    {upcoming ? <div className="pickup-detail"><Badge status={upcoming.status}/><strong>{dateTime(upcoming.scheduledAt)}</strong><p>{upcoming.address.line1}, {upcoming.address.city}</p></div>:<Empty>No upcoming pickups.</Empty>}
    <SectionLink section={role==='HOUSEHOLD'?'Schedule pickup':role==='COLLECTOR'?'Assigned pickups':'Pickup management'}>{role==='HOUSEHOLD'?'Schedule a pickup':role==='COLLECTOR'?'View assignments':'Manage pickups'}</SectionLink></section>
    {role==='HOUSEHOLD' && data.home ? <section className="panel qr-preview"><QRCodeSVG title="Your household QR code" size={104} marginSize={4} value={data.home.qrIdentifier}/><div><h2>Household QR code</h2><p>Ready for your collector to scan.</p><SectionLink section="My QR code">Show full code</SectionLink></div></section> :
      <section className="panel"><h2>{role==='COLLECTOR'?'Collection details':'Service areas'}</h2><p>{role==='COLLECTOR'?'Service area · '+(data.collector?.serviceArea?.name ?? 'Unassigned'):data.areas.filter(a=>a.active).length+' active service areas'}</p><SectionLink section={role==='COLLECTOR'?'Scan and record':'Service areas'}>{role==='COLLECTOR'?'Scan and record':'Manage areas'}</SectionLink></section>}</div>
    <section className="panel"><div className="section-heading"><h2>Recent collections</h2><SectionLink section={role==='ADMIN'?'Collection records':'Collection history'}>View all</SectionLink></div><Records bookings={data.bookings} limit={3}/></section></>;
}
