import { ArrowRight, House, ShieldCheck, Truck } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Role } from './auth';
import { Brand } from './ui';

export const portals = {
  HOUSEHOLD: { name: 'Household Portal', path: '/login/household', icon: House, description: 'Schedule pickups, show your household QR code, and track your rewards.' },
  COLLECTOR: { name: 'Waste Collector Portal', path: '/login/collector', icon: Truck, description: 'View assigned pickups, scan household codes, and record collections.' },
  ADMIN: { name: 'Administrator Portal', path: '/login/admin', icon: ShieldCheck, description: 'Manage service areas, assign collectors, and review collection activity.' },
} as const;

export function PortalSelection() {
  return <><header className="public-bar"><div className="public-header wrap"><Brand/><Link to="/">Back to home</Link></div></header>
    <main className="portal-page wrap"><h1>Choose your portal</h1><p>Sign in to the workspace for your role.</p>
      <div className="portal-grid">{(Object.keys(portals) as Role[]).map(role => {
        const { name, path, icon: Icon, description } = portals[role];
        return <section key={role} className="portal-card card"><span className="icon-tile"><Icon size={22}/></span>
          <h2>{name}</h2><p>{description}</p>
          <Link className="button" to={path} aria-label={'Sign in to the ' + name}>Sign in <ArrowRight size={16}/></Link>
          {role === 'HOUSEHOLD' && <Link className="portal-register" to="/register/household">Register as Household</Link>}
        </section>;
      })}</div>
    </main></>;
}
