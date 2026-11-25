import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, CalendarDays, Gift, LayoutDashboard, LogOut, MapPin, QrCode, Recycle, ShieldCheck, Truck, Wallet } from 'lucide-react';
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
import { api, AuthProvider, dashboardPaths, supabase, useAuth, type Role } from './auth';

function Brand() {
  return <Link className="brand" to="/"><span><Recycle size={22} /></span>EcoLoop</Link>;
}

const steps = [
  { icon: CalendarDays, title: 'Schedule a pickup', description: 'Book a collection for your household.' },
  { icon: QrCode, title: 'Hand over sorted waste', description: 'Your collector scans your household code and records dry and wet waste.' },
  { icon: Gift, title: 'Earn rewards', description: 'Build up points for responsible waste disposal.' },
];

function Landing() {
  const { session } = useAuth();
  return (
    <>
      <header className="public-header"><Brand /><nav aria-label="Account">
        {session ? <Link className="button" to="/dashboard">Dashboard</Link> : <>
          <Link to="/login">Sign in</Link><Link className="button" to="/register">Register</Link>
        </>}
      </nav></header>
      <main className="landing">
        <section className="hero">
          <div>
            <h1>Turn household waste into rewards.</h1>
            <p>EcoLoop connects households and collectors for smarter waste pickups, sorted collections, and rewards for the waste you recycle.</p>
            <Link className="button" to={session ? '/dashboard' : '/register'}>
              {session ? 'Open dashboard' : 'Create a household account'} <ArrowRight size={18} />
            </Link>
          </div>
          <div className="hero-art" aria-hidden="true">
            <div className="orbit"><Recycle size={124} strokeWidth={1.2} /></div>
            <span className="orbit-icon qr"><QrCode size={27} /></span>
            <span className="orbit-icon truck"><Truck size={30} /></span>
            <span className="orbit-icon gift"><Gift size={27} /></span>
          </div>
        </section>
        <section className="steps" aria-labelledby="steps-title">
          <h2 id="steps-title">How EcoLoop works</h2>
          <div className="cards">{steps.map(({ icon: Icon, title, description }) =>
            <article className="card" key={title}><Icon /><h3>{title}</h3><p>{description}</p></article>,
          )}</div>
        </section>
      </main>
    </>
  );
}

function AuthForm({ register = false }: { register?: boolean }) {
  const { session } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  if (session) return <Navigate to="/dashboard" replace />;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email')).trim();
    const password = String(form.get('password'));
    const name = String(form.get('name') ?? '').trim();
    setError('');
    setNotice('');
    if (register && (!name || name.length > 100)) {
      setError('Enter a name between 1 and 100 characters.');
      return;
    }

    setBusy(true);
    try {
      if (register) {
        const { data, error: failure } = await supabase.auth.signUp({
          email, password,
          options: { data: { name }, emailRedirectTo: `${window.location.origin}/auth/confirm` },
        });
        if (failure) throw failure;
        if (!data.session) setNotice('Check your email for a confirmation link. Then sign in to open your dashboard.');
      } else {
        const { error: failure } = await supabase.auth.signInWithPassword({ email, password });
        if (failure) throw failure;
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <header className="public-header"><Brand /></header>
      <main className="form-page">
        <section className="form-card">
          <h1>{register ? 'Join EcoLoop' : 'Sign in to EcoLoop'}</h1>
          <p>{register ? 'Create your household account.' : 'Open your household, collector, or administrator dashboard.'}</p>
          {!supabase && <p role="alert" className="error">Sign-in is awaiting Supabase configuration.</p>}
          {error && <p role="alert" className="error">{error}</p>}
          {notice && <p role="status" className="notice">{notice}</p>}
          <form onSubmit={submit}>
            {register && <label>Full name<input name="name" autoComplete="name" maxLength={100} required /></label>}
            <label>Email address<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
            <label>Password<input name="password" type="password" autoComplete={register ? 'new-password' : 'current-password'}
              minLength={register ? 8 : undefined} maxLength={72} required /></label>
            {register && <small>Use at least 8 characters.</small>}
            <button className="button" disabled={busy || !supabase}>
              {busy ? 'Please wait…' : register ? 'Create account' : 'Sign in'} <ArrowRight size={18} />
            </button>
          </form>
          <p>{register ? 'Already registered? ' : 'New to EcoLoop? '}
            <Link to={register ? '/login' : '/register'}>{register ? 'Sign in' : 'Register a household'}</Link>
          </p>
        </section>
      </main>
    </>
  );
}

function ConfirmEmail() {
  const { session } = useAuth();
  if (session === undefined) return <Status>Checking your confirmation…</Status>;
  if (session) return <Navigate to="/dashboard" replace />;
  return <Status>This link did not open a session. If you confirmed your email, sign in to continue. <Link to="/login">Sign in</Link></Status>;
}

function Status({ children }: { children: React.ReactNode }) {
  return <main className="form-page"><section className="form-card" aria-live="polite">{children}</section></main>;
}

function Protect({ role }: { role?: Role }) {
  const { loading, error, retry, session, profile } = useAuth();
  if (loading) return <Status>Loading your EcoLoop account…</Status>;
  if (!session) return <Navigate to="/login" replace />;
  if (error) return <Status><p role="alert">{error}</p><div className="actions">
    <button className="button" onClick={retry}>Retry</button><Logout />
  </div></Status>;
  if (!profile) return <Status>EcoLoop could not load your profile. <Logout /></Status>;
  if (role !== profile.role) return <Navigate to={dashboardPaths[profile.role]} replace />;
  return <Dashboard key={profile.id} role={profile.role} name={profile.name} token={session.access_token} />;
}

const contents = {
  HOUSEHOLD: { title: 'Household dashboard', icon: LayoutDashboard, pending: [
    ['Pickup scheduling', 'Book and track household collections.'],
    ['Household QR code', 'Display a scannable code for your collector.'],
    ['Rewards and progress', 'Track points, targets, achievements, and redemptions.'],
  ] },
  COLLECTOR: { title: 'Collector dashboard', icon: Truck, pending: [
    ['Assigned pickups', 'See your collection schedule.'],
    ['QR scanning', 'Identify households at pickup.'],
    ['Collection weighing', 'Record dry and wet waste weights.'],
  ] },
  ADMIN: { title: 'Administrator dashboard', icon: ShieldCheck, pending: [
    ['Service areas', 'Manage collection coverage and collector assignments.'],
    ['Collection oversight', 'Review pickups, missed appointments, and complaints.'],
    ['Rewards management', 'Manage rates, reward products, and redemptions.'],
  ] },
};

type DashboardData = { wallet?: { balance: number } | null; serviceArea?: { name: string } | null };
function Dashboard({ role, name, token }: { role: Role; name: string; token: string }) {
  const { title, icon: Icon, pending } = contents[role];
  const [result, setResult] = useState<{ data?: DashboardData; error?: string }>();
  useEffect(() => {
    const controller = new AbortController();
    void api<DashboardData>(`/${role.toLowerCase()}/me`, token, controller.signal).then(
      (data) => { if (!controller.signal.aborted) setResult({ data }); },
      (error: Error) => { if (!controller.signal.aborted) setResult({ error: error.message }); },
    );
    return () => controller.abort();
  }, [role, token]);

  return (
    <div className="dashboard">
      <aside className="sidebar"><Brand /><nav aria-label="Dashboard">
        <Link className="active" aria-current="page" to={dashboardPaths[role]}><Icon size={19} /> Dashboard</Link>
      </nav><Logout /></aside>
      <main className="dashboard-main">
        <h1>{title}</h1><p className="greeting">Welcome, {name}.</p>
        {!result && <p role="status">Loading dashboard details…</p>}
        {result?.error && <p className="error" role="alert">{result.error}</p>}
        {result?.data && role === 'HOUSEHOLD' && <section className="card overview"><Wallet />
          <h2>Reward wallet</h2><p>{result.data.wallet ? `${result.data.wallet.balance} points` : 'Wallet unavailable'}</p>
        </section>}
        {result?.data && role === 'COLLECTOR' && <section className="card overview"><MapPin />
          <h2>Service area</h2><p>{result.data.serviceArea?.name ?? 'No service area assigned'}</p>
        </section>}
        <section aria-labelledby="pending"><h2 id="pending">Pending features</h2>
          <div className="cards">{pending.map(([label, detail]) =>
            <article key={label} className="card"><h3>{label}</h3><p>{detail}</p></article>,
          )}</div>
        </section>
      </main>
    </div>
  );
}

function Logout() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function logout() {
    if (!supabase) return;
    setBusy(true);
    setError('');
    try {
      const { error: failure } = await supabase.auth.signOut({ scope: 'local' });
      if (failure) throw failure;
    } catch {
      setError('Sign-out failed. Try again.');
    } finally {
      setBusy(false);
    }
  }
  return <div><button className="button secondary" disabled={busy} onClick={() => void logout()}>
    <LogOut size={18} /> {busy ? 'Signing out…' : 'Sign out'}
  </button>{error && <p className="error" role="alert">{error}</p>}</div>;
}

export default function App() {
  return (
    <BrowserRouter><AuthProvider><Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<AuthForm key="login" />} />
      <Route path="/register" element={<AuthForm key="register" register />} />
      <Route path="/auth/confirm" element={<ConfirmEmail />} />
      <Route path="/dashboard" element={<Protect />} />
      {Object.entries(dashboardPaths).map(([role, path]) =>
        <Route key={role} path={path} element={<Protect role={role as Role} />} />,
      )}
      <Route path="*" element={<Status>Page not found. <Link to="/">Return home</Link></Status>} />
    </Routes></AuthProvider></BrowserRouter>
  );
}
