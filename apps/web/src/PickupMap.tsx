import { useEffect,useState } from 'react';
import { MapContainer,TileLayer,CircleMarker,Tooltip,useMap,useMapEvents } from 'react-leaflet';
import { latLngBounds } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {api,useAuth} from './auth';

export type Point={latitude:number;longitude:number};
export type Pin=Point & {label:string;vehicle?:boolean};
function Controls({pins,pick}:{pins:Pin[];pick?:(p:Point)=>void}){
 const map=useMap();
 const boundsKey=pins.map(p=>p.latitude+','+p.longitude).join(';');
 useEffect(()=>{if(pins.length)map.fitBounds(latLngBounds(pins.map(p=>[p.latitude,p.longitude])),{padding:[35,35],maxZoom:16,animate:false});},[map,boundsKey]);
 useMapEvents({click(e){if(pick)pick({latitude:e.latlng.lat,longitude:e.latlng.wrap().lng});}});
 return null;
}
export function PickupMap({pins,pick}:{pins:Pin[];pick?:(p:Point)=>void}){
 return <MapContainer center={[20,78]} zoom={4} zoomAnimation={false} fadeAnimation={false} style={{width:'100%',height:'clamp(240px,45vh,460px)',zIndex:0}}>
   <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'/>
   <Controls pins={pins} pick={pick}/>{pins.map((p,i)=><CircleMarker key={i} center={[p.latitude,p.longitude]} radius={9} pathOptions={{color:p.vehicle?'#1e293b':'#064e3b',fillOpacity:.85}}><Tooltip>{p.label}</Tooltip></CircleMarker>)}
 </MapContainer>;
}
export default function LocationPicker(){
 const {session}=useAuth();const [saved,setSaved]=useState<Point|null>(null),[chosen,setChosen]=useState<Point>(),[error,setError]=useState('');
 useEffect(()=>{const ctl=new AbortController();if(session)api<Point|null>('/household/pickup-location',session.access_token,ctl.signal).then(setSaved).catch(()=>{if(!ctl.signal.aborted)setError('Saved pin unavailable.');});return ()=>ctl.abort();},[session]);
 const p=chosen??saved;
 return <div><p>Tap the map to set or adjust the pickup pin.</p><button type="button" onClick={()=>{
   if(!navigator.geolocation){setError('GPS unavailable. Select a point on the map.');return;}
   navigator.geolocation.getCurrentPosition(pos=>{setChosen({latitude:pos.coords.latitude,longitude:pos.coords.longitude});setError('');},()=>setError('GPS unavailable or permission denied. Select a point on the map.'),{enableHighAccuracy:true,timeout:15000});
 }}>Use my location</button>{error&&<p role="alert">{error}</p>}<PickupMap pins={p?[{...p,label:'Pickup location'}]:[]} pick={setChosen}/>
 {p&&<small>Pickup pin · {p.latitude.toFixed(5)}, {p.longitude.toFixed(5)}</small>}
 {chosen&&<><input name="latitude" type="hidden" value={chosen.latitude}/><input name="longitude" type="hidden" value={chosen.longitude}/></>}</div>;
}
