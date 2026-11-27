import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { createClient } from '@supabase/supabase-js';
import { authMessage, claimEmailAttempt, recoveryEnabled, supabase } from './auth';
import { Brand } from './ui';

export default function Recovery() {
  const [email,setEmail]=useState(''), [busy,setBusy]=useState(false), [done,setDone]=useState(false), [error,setError]=useState('');
  const pending=useRef(false);
  const client=useRef<ReturnType<typeof createClient> | undefined>(undefined);
  useEffect(()=>()=>{void client.current?.auth.dispose();},[]);

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !recoveryEnabled || pending.current || done) return;
    pending.current=true;
    setBusy(true);
    setError('');
    const form=new FormData(event.currentTarget);
    try {
      if (!email) {
        if (!claimEmailAttempt('recovery')) throw new Error('Wait at least 60 seconds before requesting another email.');
        const address=String(form.get('email')).trim();
        const {error}=await supabase.auth.resetPasswordForEmail(address,{redirectTo:location.origin+'/auth/recovery'});
        if(error && (error.status===429 || error.status===0 || (error.status??0)>=500)) throw error;
        setEmail(address);
        return;
      }
      const password=String(form.get('password'));
      if(password.length<14 || new TextEncoder().encode(password).length>72 || password!==form.get('confirmation')) {
        throw new Error('Enter matching passwords of at least 14 characters and no more than 72 bytes.');
      }
      const recovery=client.current ??= createClient(import.meta.env.VITE_SUPABASE_URL,import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,{
        auth:{storageKey:'ecoloop-recovery-'+crypto.randomUUID(),persistSession:false,detectSessionInUrl:false,autoRefreshToken:false},
      });
      const {data}=await recovery.auth.getSession();
      if(!data.session){
        const {error}=await recovery.auth.verifyOtp({type:'recovery',email,token:String(form.get('code')).trim()});
        if(error) throw error;
      }
      const {error}=await recovery.auth.updateUser({password});
      if(error) throw error;
      setDone(true);
      const {error:revoke}=await recovery.auth.signOut({scope:'global'});
      if(revoke) setError('Password updated. Sign out from other devices where you are signed in.');
      await recovery.auth.dispose();
      client.current=undefined;
    } catch(failure) {
      setError(authMessage(failure,'The request could not be completed. Check the email code or try again.'));
    } finally {
      pending.current=false;
      setBusy(false);
    }
  }

  return <main className="form-page"><section className="form-card"><Brand/><h1>Reset your password</h1>
    {!recoveryEnabled ? <p>Contact your EcoLoop administrator for password recovery while email setup is pending.</p> :
      done ? <p role="status">Password updated. Return to your sign-in portal.</p> : <form onSubmit={submit}>
      {email ? <>
        <p>If the address can receive a recovery email, enter the code sent to it.</p>
        <label>Email code<input name="code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6,10}" required/></label>
        <label>New password<input name="password" type="password" autoComplete="new-password" minLength={14} maxLength={72} required/></label>
        <label>Confirm password<input name="confirmation" type="password" autoComplete="new-password" minLength={14} maxLength={72} required/></label>
      </> : <label>Email address<input name="email" type="email" autoComplete="email" maxLength={254} required/></label>}
      <button className="button" disabled={busy||!supabase}>{busy?'Please wait…':email?'Update password':'Send recovery code'}</button>
      {email&&<Link to="/login">Return to sign in to request a fresh code</Link>}
    </form>}
    {error&&<p role="alert" className="error">{error}</p>}
    <Link to="/login">Back to portal selection</Link>
  </section></main>;
}
