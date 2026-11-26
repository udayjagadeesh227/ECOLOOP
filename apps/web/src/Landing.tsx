import { ArrowRight, CalendarCheck, CalendarDays, CircleCheck, QrCode, Scale, Wallet } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from './auth';
import { Brand } from './ui';

const steps = [
  { icon: CalendarDays, title: 'Book a pickup', detail: 'Choose your waste categories and a collection slot in your service area.' },
  { icon: QrCode, title: 'Scan and collect', detail: 'Show your household QR code. Your collector weighs the dry and wet waste.' },
  { icon: Wallet, title: 'See your rewards', detail: 'Once collection is complete, your points appear in your EcoLoop wallet.' },
];
export function Landing() {
  const { session } = useAuth();
  return <><header className="public-bar"><div className="public-header wrap"><Brand/>
    <nav className="site-links" aria-label="About EcoLoop"><a href="#how">How it works</a><a href="#features">Features</a></nav>
    <nav className="account-links" aria-label="Account">{!session && <Link to="/login">Sign in</Link>}
      <Link className="button" to={session ? '/dashboard' : '/register/household'}>{session ? 'Open dashboard' : 'Register'} <ArrowRight size={16}/></Link></nav>
  </div></header>
  <main><section className="hero wrap"><div className="hero-copy">
    <h1>Turn Waste<br/><em>into Worth.</em></h1>
    <p>Schedule household waste pickups, track your collections, and earn points for the waste you sort.</p>
    <div className="actions"><Link className="button" to={session ? '/dashboard' : '/register/household'}>{session ? 'Open dashboard' : 'Register your household'}<ArrowRight size={17}/></Link>
      {!session && <Link className="button secondary" to="/login">Sign in</Link>}</div>
  </div><img className="hero-photo" src="/media/household-recycling.webp" width="1100" height="733" alt="Two green recycling bins beside flattened cardboard outside a home"/></section>
  <section id="how" className="section-band"><div className="wrap"><h2>How EcoLoop works</h2><div className="step-grid">{steps.map(({icon:Icon,title,detail},i)=>
    <article className="step" key={title}><div className="step-head"><span className="icon-tile"><Icon size={23}/></span><span className="step-number">0{i+1}</span></div><h3>{title}</h3><p>{detail}</p></article>)}</div></div></section>
  <section className="features wrap" id="features"><div><h2>One place to manage your collections</h2><p>Households, collectors, and service administrators share a record of each pickup from booking to reward.</p></div>
    <ul>{[{icon:CalendarCheck,title:'Flexible scheduling',detail:'Book regular or additional pickups and track their status.'},{icon:Scale,title:'Recorded weights',detail:'See how much dry and wet waste was collected each time.'},{icon:CircleCheck,title:'Traceable rewards',detail:'Match earned points to the collection that generated them.'}].map(({icon:Icon,title,detail})=><li key={title}><Icon size={20}/><div><h3>{title}</h3><p>{detail}</p></div></li>)}</ul></section></main>
  <footer className="public-footer"><div className="wrap"><Brand/><span>Turn Waste into Worth.</span><a href="#how">How it works</a></div></footer></>;
}
