import { useEffect, useState, type ReactNode } from 'react';
import { Award, Flame, Gift, Target } from 'lucide-react';
import { api, useAuth, type Role } from './auth';
import { Form } from './WorkflowForms';
import { DataTable, Empty, Metric } from './ui';
import { dateTime, type Mutate } from './workflow-types';

interface Goal { month:string; configured:boolean; targetKg:string; dryKg:string; wetKg:string; dryBonus:number; wetBonus:number }
interface Achievement { id:string; code:string; name:string; description:string; metric:string; threshold:string; active:boolean; value:number; awardedAt:string|null }
interface Progress { month:string; target:Goal|null; dryKg:string; wetKg:string; credits:{kind:string;points:number}[]; streak:{currentCount:number;longestCount:number}; recent:{id:string;scheduledAt:string;status:string}[]; achievements:Achievement[] }
interface Product { id:string; name:string; description:string; type:string; stock:number; pointsCost:number; active:boolean; rupeesPer100:string }
interface Redemption { id:string; rewardName:string|null; product:{name:string}; wallet?:{household:{user:{name:string}}}; pointsCost:number; status:string; createdAt:string; simulatedRupees:string|null }
interface Feedback { id:string; category:string; message:string; status:string; remarks:string|null; createdAt:string; author?:{name:string} }
interface Miss { pickupId:string; reason:string; validation:string; review:{note:string;period:string;count:number}|null; pickup:{scheduledAt:string;address:{household:{user:{name:string}}}} }
interface Note { id:string; title:string; message:string; createdAt:string; readAt:string|null }
interface Rank { rank:number; alias:string; points:number; mine:boolean }
type Auth = {token:string; root:string};
const topics = ['Missed collection','Collector behaviour','Incorrect waste weight','Incorrect reward points','Service-related complaint','General feedback'];
const metrics = ['COLLECTIONS','TOTAL_KG','STREAK','TARGETS'];
const types = ['PRODUCT','DISCOUNT','SIMULATED_CASH'];
const pretty = (s:string) => s.toLowerCase().replaceAll('_',' ');
function currentMonth() { return new Date(Date.now()+19800000).toISOString().slice(0,7); }
function Load<T>({token,root,path,children}:Auth & {path:string;children:(result:T)=>ReactNode}) {
  const [data,setData]=useState<T>();
  const [error,setError]=useState('');
  useEffect(()=>{
    const controller = new AbortController();
    setData(undefined); setError('');
    api<T>(root+path,token,controller.signal).then(v=>{ if (!controller.signal.aborted) setData(v); }).catch(e=>{ if (!controller.signal.aborted) setError(e.message); });
    return ()=>controller.abort();
  },[root,path,token]);
  if (error) return <p role="alert" className="error">{error}</p>;
  return data === undefined ? <p role="status">Loading…</p> : <>{children(data)}</>;
}
function Input({name,label,value,type='text',min,step}: {name:string;label:string;value?:string|number;type?:string;min?:number;step?:number}) {
  return <label>{label}<input required name={name} type={type} defaultValue={value} min={min} step={step}/></label>;
}
function Select({name,label,values,value}: {name:string;label:string;values:string[];value?:string}) {
  return <label>{label}<select aria-label={label} name={name} defaultValue={value}>{values.map(v=><option key={v} value={v}>{pretty(v)}</option>)}</select></label>;
}
function Options({active=true}: {active?:boolean}) {
  return <Select name="availability" label="Availability" values={['Active','Inactive']} value={active?'Active':'Inactive'}/>;
}
function configuration(f:FormData) {return {...Object.fromEntries(f),active:f.get('availability')==='Active'};}
function Targets({data}: {data:Progress}) {
  if (!data.target) return <Empty>No targets configured for this month. Collected so far: {data.dryKg} kg dry and {data.wetKg} kg wet.</Empty>;
  const target=data.target;
  return <div className="benefit-grid">{(['Dry','Wet'] as const).map(label=>{
    const dry=label==='Dry', goal=Number(dry?target.dryKg:target.wetKg), kg=Number(dry?data.dryKg:data.wetKg);
    const credit=data.credits.find(c=>c.kind===label.toUpperCase()+'_BONUS');
    const percent=Math.min(100,Math.floor(kg/goal*100));
    return <article className="card" key={label}><Target size={22}/><h2>{label} waste</h2><strong>{kg} / {goal} kg</strong>
      <progress aria-label={label+' waste target progress'} value={percent} max={100}/><p>{percent}% · {Math.max(0,goal-kg).toFixed(3)} kg remaining</p>
      <p>{credit?'Completed · '+credit.points+' bonus points earned':'In progress · '+(dry?target.dryBonus:target.wetBonus)+' bonus points available'}</p></article>;
  })}</div>;
}
function Badges({data}:{data:Achievement[]}) {
  return data.length?<div className="benefit-grid">{data.map(a=><article className="card" key={a.id}><Award size={22}/><h3>{a.name}</h3>
    <p>{a.description}</p><p>{Math.min(a.value,Number(a.threshold))} / {a.threshold} · {pretty(a.metric)}</p>
    <strong>{a.awardedAt?'Unlocked · '+dateTime(a.awardedAt):'Locked'}</strong></article>)}</div>:<Empty>No achievements configured.</Empty>;
}
function GoalForm({goal,mutate}:{goal?:Goal;mutate:Mutate}) {
  return <Form label="Save monthly targets" submit={f=>mutate('/targets',Object.fromEntries(f))}>
    {goal?<input type="hidden" name="month" value={goal.month.slice(0,7)}/>:<Input name="month" label="Month (Kolkata)" type="month" value={currentMonth()}/>}
    {(['dry','wet'] as const).map(kind=><div key={kind}><Input name={kind+'Kg'} label={kind+' target (kg)'} type="number" min={0.001} step={0.001} value={goal?.[kind==='dry'?'dryKg':'wetKg']}/>
      <Input name={kind+'Bonus'} label={kind+' bonus (points)'} type="number" min={0} value={goal?.[kind==='dry'?'dryBonus':'wetBonus']}/></div>)}
  </Form>;
}
function AchievementForm({item,mutate}:{item?:Achievement;mutate:Mutate}) {
  return <Form label="Save achievement" submit={f=>mutate('/achievements',{...configuration(f),id:item?.id})}>
    {!item&&<Input name="code" label="Unique achievement code"/>}<Input name="name" label="Achievement name" value={item?.name}/>
    <Input name="description" label="Description" value={item?.description}/><Select name="metric" label="Earned by" values={metrics} value={item?.metric}/>
    <Input name="threshold" label="Required quantity" type="number" min={0.001} step={0.001} value={item?.threshold}/><Options active={item?.active}/>
  </Form>;
}
function ProductForm({item,mutate}:{item?:Product;mutate:Mutate}) {
  const [type,setType]=useState(item?.type??'PRODUCT');
  return <Form label="Save reward" submit={f=>mutate('/rewards',{...configuration(f),id:item?.id,previousStock:item?.stock})}>
    <Input name="name" label="Reward name" value={item?.name}/><Input name="description" label="Description" value={item?.description}/>
    <label>Reward type<select name="type" value={type} onChange={e=>setType(e.target.value)}>{types.map(t=><option value={t} key={t}>{pretty(t)}</option>)}</select></label>
    <Input name="pointsCost" label="Required points" type="number" min={1} value={item?.pointsCost}/>
    <Input name="stock" label="Available units" type="number" min={0} value={item?.stock}/>
    {type==='SIMULATED_CASH'&&<Input name="rupeesPer100" label="Simulated rupees per 100 points" type="number" min={0.01} step={0.01} value={item?.rupeesPer100??10}/>}
    <Options active={item?.active}/></Form>;
}
function RewardCard({item,balance,mutate}:{item:Product;balance:number;mutate:Mutate}) {
  const {profile}=useAuth();
  const intentKey='ecoloop:redeem:'+profile?.id+':'+item.id;
  return <article className="card"><Gift size={22}/><h3>{item.name}</h3><p>{item.description}</p><p>{item.pointsCost} points · {item.stock} available</p>
    {item.type==='SIMULATED_CASH'&&<p>Simulated value ₹{(item.pointsCost*Number(item.rupeesPer100)/100).toFixed(2)}</p>}
    <button disabled={balance<item.pointsCost||!item.stock} onClick={async()=>{
      if (!window.confirm('Use '+item.pointsCost+' points for '+item.name+'?')) return;
      const requestId=sessionStorage.getItem(intentKey) ?? crypto.randomUUID();
      sessionStorage.setItem(intentKey,requestId);
      if(await mutate('/redemptions',{productId:item.id,requestId,expectedCost:item.pointsCost})) sessionStorage.removeItem(intentKey);
    }}>{!item.stock?'Out of stock':balance<item.pointsCost?'Insufficient points':'Redeem reward'}</button></article>;
}
function History({rows,admin,mutate}:{rows:Redemption[];admin:boolean;mutate:Mutate}) {
  if(!rows.length) return <Empty>No redemption requests yet.</Empty>;
  return <div className="record-list">{rows.map(r=>{
    const actions = r.status==='PENDING'?(admin?['APPROVED','REJECTED']:['CANCELLED']):r.status==='APPROVED'&&admin?['FULFILLED','REJECTED']:[];
    return <article className="card" key={r.id}><h3>{r.rewardName??r.product.name}</h3><p>{r.wallet?.household.user.name} {dateTime(r.createdAt)}</p>
      <strong>{pretty(r.status)} · {r.pointsCost} points</strong>{r.simulatedRupees!==null&&<p>Simulated value ₹{r.simulatedRupees}</p>}
      <div className="benefit-actions">{actions.map(status=><button key={status} onClick={()=>{if(window.confirm('Mark this request '+pretty(status)+'?'))
        void mutate('/redemptions/'+r.id+(admin?'':'/cancel'),{status});}}>{{APPROVED:'Approve',REJECTED:'Reject and refund',FULFILLED:'Mark fulfilled',CANCELLED:'Cancel and refund'}[status]}</button>)}</div></article>;
  })}</div>;
}
function Submissions({rows,admin,mutate}:{rows:Feedback[];admin:boolean;mutate:Mutate}) {
  return <>{!admin&&<Form label="Submit" submit={f=>mutate('/feedback',Object.fromEntries(f))}><Select name="category" label="Topic" values={topics}/>
    <label>Message<textarea required name="message" maxLength={2000}/></label></Form>}
    <h2>{admin?'Submissions':'Your submissions'}</h2>{!rows.length&&<Empty>No submissions yet.</Empty>}
    {rows.map(r=><article className="card" key={r.id}><h3>{r.category}</h3><strong>{pretty(r.status)}</strong><p>{r.author?.name} {dateTime(r.createdAt)}</p><p>{r.message}</p>
      {r.remarks&&<p>Administrator response · {r.remarks}</p>}{admin&&r.status!=='CLOSED'&&<Form label="Update submission" submit={f=>mutate('/feedback/'+r.id,Object.fromEntries(f))}>
      <Select name="status" label="Status" values={r.status==='RESOLVED'?['CLOSED','IN_REVIEW','RESOLVED']:['IN_REVIEW','RESOLVED']}/>
      <label>Resolution remarks<textarea required name="remarks" maxLength={1000} defaultValue={r.remarks??''}/></label></Form>}</article>)}</>;
}

export const householdBenefits=['Monthly targets','Collection streaks','Achievements','Leaderboard','Redeem rewards','Redemption history','Complaints and feedback','Notifications'];
export const adminBenefits=['Target configuration','Achievement management','Reward catalogue','Redemption requests','Missed appointments','Complaint management'];
export function Benefits({section,role,token,mutate,balance}:{section:string;role:Role;token:string;mutate:Mutate;balance:number}) {
  const auth={token,root:'/'+role.toLowerCase()}, admin=role==='ADMIN';
  const [month,setMonth]=useState(currentMonth), [scope,setScope]=useState('month');
  const monthField=<label>Month (Kolkata)<input type="month" value={month} onChange={e=>{if(e.target.value)setMonth(e.target.value);}}/></label>;
  switch(section) {
    case 'Monthly targets': case 'Collection streaks': case 'Achievements':
      return <>{section==='Monthly targets'&&monthField}<Load<Progress> {...auth} path={'/progress?month='+month}>{p=>section==='Monthly targets'?<Targets data={p}/>:section==='Achievements'?<Badges data={p.achievements}/>:<>
        <div className="metrics"><Metric icon={Flame} label="Current streak" value={p.streak.currentCount}/><Metric icon={Award} label="Longest streak" value={p.streak.longestCount}/></div>
        <p>Completed regular pickups count. A validated household miss resets the streak. Additional pickups, cancellations and excused misses are skipped.</p>
        <h2>Recent eligible pickups</h2>{p.recent.length?<DataTable caption="Participation history" headings={['Scheduled pickup','Outcome']} rows={p.recent.map(r=>({id:r.id,cells:[dateTime(r.scheduledAt),pretty(r.status)]}))}/>:<Empty>No eligible pickups yet.</Empty>}</>}</Load></>;
    case 'Leaderboard': return <><label>Ranking period<select value={scope} onChange={e=>setScope(e.target.value)}><option value="month">Monthly</option><option value="all">All time</option></select></label>
      {scope==='month'&&monthField}<Load<{leaders:Rank[];own:Rank}> {...auth} path={'/leaderboard?scope='+scope+'&month='+month}>{r=><><p>Your rank · <strong>#{r.own.rank}</strong> · {r.own.points} earned points</p>
      <DataTable caption="Top households" headings={['Rank','Household','Earned points']} rows={r.leaders.map(x=>({id:x.alias,cells:[x.rank,x.alias+(x.mine?' (you)':''),x.points]}))}/></>}</Load></>;
    case 'Target configuration': return <><details className="card"><summary>Configure a month</summary><GoalForm mutate={mutate}/></details>
      <Load<Goal[]> {...auth} path="/targets">{rows=>rows.length?rows.map(r=><details className="card" key={r.month}><summary>{r.month.slice(0,7)} · {r.configured?r.dryKg+' kg dry / '+r.wetKg+' kg wet':'Configure split for existing '+r.targetKg+' kg target'}</summary><GoalForm goal={r} mutate={mutate}/></details>):<Empty/>}</Load></>;
    case 'Achievement management': return <><details className="card"><summary>Create achievement</summary><AchievementForm mutate={mutate}/></details>
      <Load<Achievement[]> {...auth} path="/achievements">{rows=>rows.map(r=><details className="card" key={r.id}><summary>{r.name} · {r.active?'Active':'Inactive'}</summary><AchievementForm item={r} mutate={mutate}/></details>)}</Load></>;
    case 'Reward catalogue': case 'Redeem rewards': return <>{admin?<details className="card"><summary>Create reward</summary><ProductForm mutate={mutate}/></details>:<p>Available balance · <strong>{balance} points</strong></p>}
      <Load<Product[]> {...auth} path="/rewards">{rows=>rows.length?<div className="benefit-grid">{rows.map(r=>admin?<details key={r.id} className="card"><summary>{r.name} · {r.active?'Active':'Inactive'}</summary><ProductForm item={r} mutate={mutate}/></details>:<RewardCard key={r.id} item={r} balance={balance} mutate={mutate}/>)}</div>:<Empty>No rewards available.</Empty>}</Load></>;
    case 'Redemption requests': case 'Redemption history': return <Load<Redemption[]> {...auth} path="/redemptions">{rows=><History rows={rows} admin={admin} mutate={mutate}/>}</Load>;
    case 'Complaint management': case 'Complaints and feedback': return <Load<Feedback[]> {...auth} path="/feedback">{rows=><Submissions rows={rows} admin={admin} mutate={mutate}/>}</Load>;
    case 'Missed appointments': return <Load<Miss[]> {...auth} path="/misses">{rows=>rows.length?rows.map(r=><article className="card" key={r.pickupId}><h3>{r.pickup.address.household.user.name}</h3>
      <p>{dateTime(r.pickup.scheduledAt)} · {pretty(r.validation)}</p><p>{r.reason}</p>{r.review&&<p>{r.review.note} · {r.review.count} validated misses in {r.review.period} at review time</p>}{r.validation==='PENDING'&&<Form label="Record decision" submit={f=>{
        if (!window.confirm('Finalize this review? The fourth household-caused miss deducts unspent points earned that month.')) return Promise.resolve(false);
        return mutate('/misses/'+r.pickupId,Object.fromEntries(f));}}><Select name="validation" label="Decision" values={['EXCUSED','HOUSEHOLD']}/>
        <label>Review reason<textarea required name="remarks" maxLength={500}/></label></Form>}</article>):<Empty>No missed appointments.</Empty>}</Load>;
    case 'Notifications': return <Load<Note[]> {...auth} path="/notifications">{rows=>rows.length?rows.map(n=><article className="card" key={n.id}><h3>{n.title}</h3><p>{n.message}</p>
      <small>{dateTime(n.createdAt)} · {n.readAt?'Read':'Unread'}</small>{!n.readAt&&<div><button onClick={()=>void mutate('/notifications/'+n.id+'/read')}>Mark as read</button></div>}</article>):<Empty>No notifications yet.</Empty>}</Load>;
  }
}
