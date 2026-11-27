import { useEffect, useRef, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CalendarDays, ClipboardList, Coins, History, House, LayoutDashboard, ListChecks, MapPin, Menu, QrCode, RefreshCw, ScanLine, SlidersHorizontal, Truck, UserRound, Wallet, X, type LucideIcon } from 'lucide-react';
import type { Role } from './auth';

import { Award, Trophy, Gift, Target, Flame, MessageSquare, CalendarX } from 'lucide-react';
import { adminBenefits, householdBenefits } from './Benefits';

export const navigation = {
  HOUSEHOLD: ['Overview','Schedule pickup','My bookings','Track My Collector','My QR code','Collection history','Reward wallet',...householdBenefits,'Profile'],
  COLLECTOR: ['Overview','Assigned pickups','Pickup Navigation','Scan and record','Collection history'],
  ADMIN: ['Overview','Households','Collectors','Live Collector Tracking','Service areas','Pickup management','Waste reward rates','Collection records','Reward transactions',...adminBenefits],
};
const icons: Record<string, LucideIcon> = {
  'Track My Collector':MapPin,'Pickup Navigation':MapPin,'Live Collector Tracking':MapPin,
  'Monthly targets':Target, 'Collection streaks':Flame, Achievements:Award, Leaderboard:Trophy, 'Redeem rewards':Gift,
  'Redemption history':History, 'Complaints and feedback':MessageSquare, 'Target configuration':Target,
  'Achievement management':Award, 'Reward catalogue':Gift, 'Redemption requests':ClipboardList,
  'Missed appointments':CalendarX, 'Complaint management':MessageSquare,
  Overview: LayoutDashboard, 'Schedule pickup': CalendarDays, 'My bookings': ClipboardList, 'My QR code': QrCode,
  'Collection history': History, 'Reward wallet': Wallet, Notifications: Bell, Profile: UserRound, 'Assigned pickups': ListChecks,
  'Scan and record': ScanLine, Households: House, Collectors: Truck, 'Service areas': MapPin, 'Pickup management': ClipboardList,
  'Waste reward rates': SlidersHorizontal, 'Collection records': History, 'Reward transactions': Coins,
};
const roleNames = {HOUSEHOLD: 'Household', COLLECTOR: 'Collector', ADMIN: 'Administrator'};
function SidebarNav({role,section,go}: {role: Role; section: string; go: () => void}) {
  return <nav className="side-nav" aria-label="Workspace navigation">{navigation[role].map(s => {
    const Icon = icons[s];
    return <Link key={s} aria-current={s === section ? 'page' : undefined} to={{search:new URLSearchParams({section:s}).toString()}} onClick={go}><Icon size={18}/>{s}</Link>;
  })}</nav>;
}
export function DashboardLayout({role,section,name,brand,logout,onNavigate,onRefresh,children}: {
  role: Role; section: string; name: string; brand: ReactNode; logout: ReactNode; onNavigate: () => void; onRefresh: () => void; children: ReactNode;
}) {
  const drawer = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  function closeDrawer() { drawer.current?.close(); }
  function navigate() { closeDrawer(); onNavigate(); requestAnimationFrame(() => heading.current?.focus()); }
  useEffect(() => {
    const desktop = matchMedia('(min-width: 981px)');
    const resize = () => { if (desktop.matches) closeDrawer(); };
    desktop.addEventListener('change',resize);
    return () => desktop.removeEventListener('change',resize);
  }, []);
  const nav = <SidebarNav role={role} section={section} go={navigate}/>;
  const title = section === 'Overview' ? 'Welcome back, ' + (name.trim().split(/\s+/)[0] || 'there') : section;
  return <div className="dashboard"><a href="#workspace-content" className="skip">Skip to content</a>
    <aside className="sidebar"><div className="side-brand">{brand}</div>{nav}<div className="side-bottom">{logout}</div></aside>
    <dialog className="drawer" ref={drawer} aria-label="Workspace menu" onClick={e=>{if(e.target===drawer.current)closeDrawer();}}>
      <div className="drawer-inner"><div className="drawer-header">{brand}<button aria-label="Close menu" className="icon-button" onClick={closeDrawer}><X size={20}/></button></div>
      {nav}<div className="side-bottom">{logout}</div></div></dialog>
    <div className="workspace"><header className="topbar"><div><button className="icon-button menu-toggle" aria-label="Open workspace menu" onClick={()=>drawer.current?.showModal()}><Menu size={20}/></button>
      <span className="workspace-label">{roleNames[role]} workspace</span></div>
      <div>{role==='HOUSEHOLD' && <Link className="icon-button" aria-label="Open notifications" to={{search:'section=Notifications'}} onClick={navigate}><Bell size={19}/></Link>}
      <span className="avatar" aria-hidden="true">{name.trim().slice(0,1).toUpperCase()}</span><span className="user-name">{name}</span></div></header>
      <main id="workspace-content" className="flow" tabIndex={-1}><header className="page-heading"><div><h1 ref={heading} tabIndex={-1}>{title}</h1>
        {section === 'Overview' && <p>{role === 'HOUSEHOLD' ? 'Your pickups, recycling activity, and rewards.' : role === 'COLLECTOR' ? 'Your assignments and collection activity.' : 'Collection activity across your service areas.'}</p>}</div>
        <button className="button secondary refresh" aria-label="Refresh workspace" onClick={onRefresh}><RefreshCw size={16}/><span>Refresh</span></button></header>
        {children}</main></div></div>;
}
