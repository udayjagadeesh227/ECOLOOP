import {Router} from 'express';
import {prisma} from '../db/prisma.js';
import {route} from '../http.js';
import {currentProfile} from '../middleware/authorization.js';
import {transact,currentAddress} from '../services/operations.js';
import {requireValue,uuid} from '../services/pickup-rules.js';
import {activeWindow,interval,numeric,point} from '../services/locations.js';
import type {PickupStatus} from '../generated/prisma/client.js';

const active:PickupStatus[]=['ACCEPTED','IN_PROGRESS'];
export function tracking(){
 const router=Router();
 router.get('/household/pickup-location',route(async(_req,res)=>{
   const address=await currentAddress(prisma,currentProfile(res).id);
   res.json(address?await prisma.addressPoint.findUnique({where:{addressId:address.id}}):null);
 }));
 for(const role of ['collector','household','admin']){
   router.get('/'+role+'/tracking',route(async(req,res)=>{
     const id=currentProfile(res).id,now=new Date();
     const rows=await prisma.pickupBooking.findMany({where:{
       status:{in:role==='household'?active:['ASSIGNED',...active]},
       ...(role==='household'?{address:{householdId:id},scheduledAt:activeWindow(now)}:{}),
       assignment:role==='collector'?{collectorId:id}:{isNot:null},
       ...(role==='admin'&&req.query.areaId?{address:{areaId:uuid(req.query.areaId)}}:{})
     },select:{id:true,status:true,scheduledAt:true,address:{select:{point:true,line1:true,areaId:true}},
       assignment:{select:{assignedAt:true,collector:{select:{userId:true,user:{select:{name:true}},position:true}}}}},orderBy:{scheduledAt:'asc'}});
     const pickups=rows.map(row=>{
       const a=row.assignment!,c=a.collector,p=c.position;
       const eligible=active.includes(row.status)&&Math.abs(+row.scheduledAt-+now)<=7200000;
       const permitted=eligible && p?.sessionId && p.pickupId===row.id && +p.assignmentTime===+a.assignedAt;
       const age=permitted && p.measuredAt ? +now-+p.measuredAt : Infinity;
       const state=age<=45000?'Live':age<=120000?'Stale':'Offline';
       return {id:row.id,status:row.status,eligible,address:row.address.line1,areaId:row.address.areaId,destination:row.address.point,
         collector:c.user.name,collectorId:c.userId,state,lastUpdated:permitted?p.measuredAt:null,
         location:state==='Live'&&p?{latitude:p.latitude,longitude:p.longitude,accuracy:p.accuracy}:null};
     });
     res.json({interval,pickups});
   }));
 }
 for(const action of ['start','update','stop']){
   router.post('/collector/tracking/'+action,route(async(req,res)=>{
     const collectorId=currentProfile(res).id,body=req.body??{},sessionId=uuid(body.sessionId);
     await transact(async db=>{
       const now=new Date(),where={collectorId},empty={latitude:null,longitude:null,accuracy:null,measuredAt:null};
       if(action==='stop'){
         await db.collectorPosition.updateMany({where:{collectorId,sessionId},data:{sessionId:null,...empty}});return;
       }
       const pickupId=uuid(body.pickupId);
       const assigned=await db.collectorAssignment.findFirst({where:{collectorId,pickupId,pickup:{status:{in:active},scheduledAt:activeWindow(now)}}});
       requireValue(assigned,'Pickup unavailable for location sharing.',404);
       const old=await db.collectorPosition.findUnique({where});
       requireValue(!old || (action==='update' && !old.measuredAt) || +now-+old.updatedAt>=interval-500,'Please wait before sending another location.',429);
       if(action==='start'){
         const data={pickupId,sessionId,assignmentTime:assigned.assignedAt,...empty,updatedAt:now};
         requireValue(!old?.sessionId || +now-+old.updatedAt>120000,'Stop the existing sharing session first.',409);
         await db.collectorPosition.upsert({where,create:{collectorId,...data},update:data});return;
       }
       requireValue(old?.sessionId===sessionId && old.pickupId===pickupId && +old.assignmentTime===+assigned.assignedAt,'Sharing session ended.',409);
       const measuredAt=new Date(numeric(body.timestamp,+now-45000,+now+2000));
       requireValue(!old.measuredAt || measuredAt>old.measuredAt,'GPS fix is out of date.',409);
       await db.collectorPosition.update({where,data:{...point(body),accuracy:numeric(body.accuracy,0,100000),measuredAt,updatedAt:now}});
     });
     res.json({ok:true});
   }));
 }
 return router;
}
