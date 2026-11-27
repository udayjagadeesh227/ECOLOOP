import { Brand } from './ui';
import { Landing } from './Landing';
import { portals, PortalSelection } from './Portals';
import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, Eye, EyeOff, LoaderCircle, LogOut } from 'lucide-react';
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, authMessage, claimEmailAttempt, dashboardPaths, signInToPortal, supabase, useAuth, type Role } from './auth';

const Recovery=lazy(()=>import('./Recovery'));

const WorkflowDashboard = lazy(() => import('./WorkflowDashboard').then(module => ({ default: module.WorkflowDashboard })));

function AuthForm({ role, register = false }: { role: Role; register?: boolean }) {
  const { session, profile, loading, error: profileError, retry } = useAuth();
  const { name: portalName, icon: Icon } = portals[role];
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [visible, setVisible] = useState(false);

  if (loading) return <Status>Checking your session…</Status>;
  if (session && profileError) return <Status><p role="alert">{profileError}</p><button onClick={retry}>Retry</button><Logout/></Status>;
  if (session && profile && profile.role !== role) return <Status>You are already signed in to the {portals[profile.role].name}. Sign out to switch accounts.<Logout/><Link to="/login">Back to portal selection</Link></Status>;
  if (session && profile) return <Navigate to={dashboardPaths[profile.role]} replace />;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || busy || pending.current) return;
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
    if(register && !claimEmailAttempt('registration')) {
      setError('Wait at least 60 seconds before requesting another confirmation email.');
      setBusy(false);
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    try {
      if (register) {
        const { data, error: failure } = await supabase.auth.signUp({
          email, password,
          options: { data: { name, ecoloop_signup: 'household' }, emailRedirectTo: `${window.location.origin}/auth/confirm` },
        });
        if (failure) throw failure;
        if (!data.session) setNotice('Check your email for a confirmation link. Then sign in to open your dashboard.');
      } else {
        await signInToPortal(role, email, password, controller.signal);
      }
    } catch (failure) {
      if (!controller.signal.aborted) setError(authMessage(failure, 'Authentication is temporarily unavailable. Try again.'));
    } finally {
      pending.current = null;
      setBusy(false);
    }
  }

  return (
    <>
      <header className="public-bar"><div className="public-header wrap"><Brand /><Link to="/">Back to home</Link></div></header>
      <main className="form-page">
        <section className="form-card">
          <span className="icon-tile portal-mark"><Icon size={22}/></span>
          <h1>{register ? 'Register your household' : portalName}</h1>
          <p>{register ? 'Use your email to create an account and confirm your registration.' :
            role === 'ADMIN' ? 'Restricted access. Sign in with your administrator account.' :
            role === 'COLLECTOR' ? 'Authorized personnel only. Use your assigned collector account.' : 'Sign in to schedule pickups and view your rewards.'}</p>
          {!supabase && <p role="alert" className="error">Sign-in is awaiting Supabase configuration.</p>}
          {error && <p role="alert" className="error">{error}</p>}
          {notice && <p role="status" className="notice">{notice}</p>}
          <form onSubmit={submit}>
            {register && <label>Full name<input name="name" autoComplete="name" maxLength={100} required /></label>}
            <label>Email address<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
            <div className="password-field"><label htmlFor="account-password">Password</label><div className="password-input"><input id="account-password" name="password" type={visible ? 'text' : 'password'} autoComplete={register ? 'new-password' : 'current-password'}
              minLength={register ? 8 : undefined} maxLength={72} required /><button type="button" aria-label={visible ? 'Hide password' : 'Show password'} aria-pressed={visible} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={18}/> : <Eye size={18}/>}</button></div></div>
            {register && <small>Use at least 8 characters.</small>}
            <button className="button" disabled={busy || !supabase}>
              {busy ? 'Please wait…' : register ? 'Create account' : 'Sign in'} {busy ? <LoaderCircle className="spin" size={17}/> : <ArrowRight size={17}/>}
            </button>
          </form>
          {!register && <p><Link to="/auth/recovery">Forgot password?</Link></p>}
          {role === 'HOUSEHOLD' && <p>{register ? 'Already registered? ' : 'New to EcoLoop? '}
            <Link to={register ? portals.HOUSEHOLD.path : '/register/household'}>{register ? 'Household sign in' : 'Register as Household'}</Link>
          </p>}
          <p className="portal-back"><Link to="/login">Back to portal selection</Link></p>
        </section>
      </main>
    </>
  );
}

function ConfirmEmail() {
  const { session, loading, error, retry } = useAuth();
  if (loading) return <Status>Checking your confirmation…</Status>;
  if (error) return <Status><p role="alert">{error}</p><button onClick={retry}>Retry</button><Logout/></Status>;
  if (session) return <Navigate to="/dashboard" replace />;
  return <Status>This link did not open a session. If you confirmed your email, sign in to continue. <Link to="/login/household">Household sign in</Link></Status>;
}

function Status({ children }: { children: React.ReactNode }) {
  return <main className="form-page"><section className="form-card" aria-live="polite"><Brand/><div className="status-body">{children}</div></section></main>;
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
  return <Suspense fallback={<Status>Loading dashboard…</Status>}><WorkflowDashboard brand={<Brand />} logout={<Logout />} key={profile.id} role={profile.role} name={profile.name} token={session.access_token} /></Suspense>;
}

function Logout() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function logout() {
    if (!supabase || busy) return;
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
      <Route path="/login" element={<PortalSelection />} />
      {(Object.keys(portals) as Role[]).map(role =>
        <Route key={role} path={portals[role].path} element={<AuthForm key={role} role={role}/>}/>)}
      <Route path="/register" element={<Navigate to="/register/household" replace/>} />
      <Route path="/register/household" element={<AuthForm key="register" role="HOUSEHOLD" register/>} />
      <Route path="/auth/confirm" element={<ConfirmEmail />} />
      <Route path="/auth/recovery" element={<Suspense fallback={<Status>Loading recovery…</Status>}><Recovery/></Suspense>} />
      <Route path="/dashboard" element={<Protect />} />
      {Object.entries(dashboardPaths).map(([role, path]) =>
        <Route key={role} path={path} element={<Protect role={role as Role} />} />,
      )}
      <Route path="*" element={<Status>Page not found. <Link to="/">Return home</Link></Status>} />
    </Routes></AuthProvider></BrowserRouter>
  );
}
