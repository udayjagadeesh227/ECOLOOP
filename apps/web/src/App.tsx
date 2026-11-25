import { Brand } from './ui';
import { Landing } from './Landing';
import { lazy, Suspense, useState, type FormEvent } from 'react';
import { ArrowRight, Eye, EyeOff, LoaderCircle, LogOut } from 'lucide-react';
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, dashboardPaths, supabase, useAuth, type Role } from './auth';

const WorkflowDashboard = lazy(() => import('./WorkflowDashboard').then(module => ({ default: module.WorkflowDashboard })));

function AuthForm({ register = false }: { register?: boolean }) {
  const { session } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [visible, setVisible] = useState(false);

  if (session) return <Navigate to="/dashboard" replace />;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || busy) return;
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
      <header className="public-bar"><div className="public-header wrap"><Brand /><Link to="/">Back to home</Link></div></header>
      <main className="form-page">
        <section className="form-card">
          <h1>{register ? 'Create your account' : 'Welcome back'}</h1>
          <p>{register ? 'Register your household to schedule pickups and earn rewards.' : 'Sign in to your EcoLoop workspace.'}</p>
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
