import {useEffect,useState,useRef} from 'react';
import {api,type Role} from './auth';
import {PickupMap,type Pin,type Point} from './PickupMap';
import {dateTime,type Workspace} from './workflow-types';

type Pickup={id:string;eligible:boolean;collectorId:string;collector:string;areaId:string;status:string;address:string;state:string;lastUpdated:string|null;destination:Point|null;location:(Point&{accuracy:number})|null};
type Feed={pickups:Pickup[];interval:number};
async function send(token:string,action:string,body:object){
 const r=await fetch('/api/collector/tracking/'+action,{method:'POST',keepalive:action==='stop',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
 if(!r.ok)throw new Error((await r.json()).message??'Location sharing unavailable.');
}
export default function Tracking({role,token,data}:{role:Role;token:string;data:Workspace}){
 const [feed,setFeed]=useState<Feed>(),[filter,setFilter]=useState(''),[person,setPerson]=useState(''),[choice,setChoice]=useState(''),[error,setError]=useState(''),[sharing,setSharing]=useState(false);
 const cleanup=useRef<()=>void>(()=>{}), [refresh,bump]=useState(0);
 const [feedError,setFeedError]=useState(false);
 const activePickup=useRef('');
 const base='/'+role.toLowerCase()+'/tracking';
 useEffect(()=>{const ctl=new AbortController();let timer:number;
   async function poll(){try{if(document.hidden)return;const value=await api<Feed>(base+(filter?'?areaId='+encodeURIComponent(filter):''),token,ctl.signal);
     if(!ctl.signal.aborted && !document.hidden){setFeedError(false);setFeed(value);if(activePickup.current && !value.pickups.some(p=>p.id===activePickup.current&&p.eligible))cleanup.current();}
   }catch{if(!ctl.signal.aborted){setFeed(undefined);setFeedError(true);}}
   finally{if(!ctl.signal.aborted)timer=window.setTimeout(poll,10000);}}
   const visibility=()=>{
     if(document.hidden){
       setFeed(undefined);
       cleanup.current();
     } else bump(n=>n+1);
   };
   document.addEventListener('visibilitychange',visibility);
   setFeed(undefined);void poll();
   return ()=>{ctl.abort();clearTimeout(timer);document.removeEventListener('visibilitychange',visibility);};
 },[base,token,filter,refresh]);
 useEffect(()=>()=>cleanup.current(),[token]);
 const pickups=(feed?.pickups??[]).filter(r=>!person||r.collectorId===person);
 const selected=pickups.find(r=>r.id===choice)??pickups[0];
 const pins:Pin[]=[];
 for(const r of pickups){
   if(r.destination)pins.push({...r.destination,label:r.address});
   if(r.location)pins.push({...r.location,vehicle:true,label:r.collector});
 }
 function start(){
   if(!navigator.geolocation||!selected?.eligible){setError('GPS or eligible pickup unavailable.');return;}
   const ids={sessionId:crypto.randomUUID(),pickupId:selected.id};
   let cancelled=false,watch:number|undefined,posting=false,last=0;
   const started=send(token,'start',ids);
   const stop=()=>{if(cancelled)return;cancelled=true;if(watch!==undefined)navigator.geolocation.clearWatch(watch);
     setSharing(false);void started.then(()=>send(token,'stop',ids)).then(()=>bump(n=>n+1)).catch(()=>setError('Stop could not be confirmed. Your device has stopped sending fixes.'));};
   activePickup.current=selected.id;cleanup.current=()=>{activePickup.current='';stop();};setSharing(true);setError('');
   void started.then(()=>{if(cancelled)return;
     watch=navigator.geolocation.watchPosition(async pos=>{
       if(cancelled||posting||Date.now()-last<(feed?.interval??12000))return;
       posting=true;last=Date.now();
       try{await send(token,'update',{...ids,latitude:pos.coords.latitude,longitude:pos.coords.longitude,accuracy:pos.coords.accuracy,timestamp:pos.timestamp});if(!cancelled)bump(n=>n+1);}
       catch(e){if(!cancelled){stop();setError((e as Error).message);}}finally{posting=false;}
     },err=>{stop();setError(err.code===1?'GPS permission denied. Sharing stopped.':'GPS fix unavailable. Sharing stopped.');},{enableHighAccuracy:true,timeout:15000,maximumAge:0});
   }).catch(e=>{if(!cancelled){activePickup.current='';cleanup.current=()=>{};setSharing(false);setError(e.message);}});
 }
 return <>{role==='ADMIN'&&<div className="filters"><label>Service area<select value={filter} onChange={e=>{setFilter(e.target.value);setPerson('');}}><option value="">All areas</option>{data.areas.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
 <label>Collector<select value={person} onChange={e=>setPerson(e.target.value)}><option value="">All collectors</option>{data.people.filter(p=>p.collector&&(!filter||p.collector.serviceAreaId===filter)).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label></div>}
 {error&&<p role="alert">{error}</p>}
 {feedError&&<p role="alert">Tracking feed unavailable. Retrying…</p>}
 {selected?<><label>Pickup destination<select disabled={sharing} value={selected.id} onChange={e=>setChoice(e.target.value)}>{pickups.map(r=><option key={r.id} value={r.id}>{r.collector} · {r.address}</option>)}</select></label>
 <p>{selected.collector} · {selected.status} · {selected.state}{selected.lastUpdated?' · Last GPS fix '+dateTime(selected.lastUpdated):''}</p>
 {selected.location&&<p>GPS accuracy ±{Math.round(selected.location.accuracy)} m</p>}
 {!selected.destination&&<p>No pickup pin saved. Use the street address.</p>}
 {role==='COLLECTOR'&&<a href={'https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(selected.destination?selected.destination.latitude+','+selected.destination.longitude:selected.address)} target="_blank" rel="noreferrer">Navigate to pickup</a>}</>:<p>{feed?'No eligible assigned pickup.':'Loading tracking…'}</p>}
 {role==='COLLECTOR'&&<><p>{sharing?'Location sharing active.':'Location sharing is off.'} Keep this section open while sharing with dispatch and the selected household.</p>
 <button disabled={!sharing&&!selected?.eligible} onClick={sharing?()=>cleanup.current():start}>{sharing?'Stop location sharing':'Start location sharing'}</button></>}
 <PickupMap pins={pins}/>
 {role==='ADMIN'&&feed&&data.people.filter(p=>p.collector&&(!filter||p.collector.serviceAreaId===filter)&&(!person||p.id===person)).map(p=><p key={p.id}>{p.name} · {pickups.find(r=>r.collectorId===p.id&&r.state!=='Offline')?.state??'Offline'}</p>)}</>;
}
