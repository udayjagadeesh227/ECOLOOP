import type { Input } from './operations.js';
import { requireValue } from './pickup-rules.js';
export function numeric(value:unknown,min:number,max:number) {
  requireValue(typeof value==='number' && Number.isFinite(value) && value>=min && value<=max,'Invalid GPS value.');
  return value;
}
export function point(input:Input) {
  return {latitude:numeric(input.latitude,-90,90),longitude:numeric(input.longitude,-180,180)};
}
export const interval=Math.min(15,Math.max(10,Number(process.env.GPS_INTERVAL_SECONDS)||12))*1000;
export const activeWindow=(now:Date)=>({gte:new Date(+now-7200000),lte:new Date(+now+7200000)});
