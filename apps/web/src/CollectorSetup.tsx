import { useState } from 'react';
import { AreaOptions, Form } from './WorkflowForms';
import { recoveryEnabled } from './auth';
import type { Area, Mutate } from './workflow-types';

export function CollectorSetup({areas, mutate}: {areas: Area[]; mutate: Mutate}) {
  const [setup, setSetup] = useState(recoveryEnabled ? 'recovery' : 'manual');
  return <details className="card"><summary>Add Collector</summary>
    <Form label="Create collector" submit={form => mutate('/collectors', Object.fromEntries(form))}>
      <label>Full name<input name="name" maxLength={100} required/></label>
      <label>Email address<input name="email" type="email" maxLength={254} required/></label>
      <label>Phone number<input name="phone" type="tel" maxLength={20} required/></label>
      <label>Service area<select name="areaId" required><AreaOptions areas={areas}/></select></label>
      <label>Password setup<select name="setup" value={setup} onChange={event => setSetup(event.target.value)}>
        {recoveryEnabled && <option value="recovery">Collector sets their own password by email</option>}
        <option value="manual">Administrator sets password</option>
      </select></label>
      {setup === 'manual' ? <>
        <label>Set collector password<input type="password" autoComplete="new-password" name="password" required minLength={14} maxLength={72}/></label>
        <p>Verify the email owner and deliver the unique password privately.</p>
      </> : <p>After saving, ask the collector to open Forgot password in the Collector portal. This requires the recovery email setup.</p>}
    </Form>
  </details>;
}
