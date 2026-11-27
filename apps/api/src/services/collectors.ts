import { createClient } from '@supabase/supabase-js';
import { randomBytes } from 'node:crypto';
import { prisma } from '../db/prisma.js';
import type { Prisma } from '../generated/prisma/client.js';
import { field, requireValue, uuid } from './pickup-rules.js';
import { transact, type Input } from './operations.js';

export async function staffProfile(db:Prisma.TransactionClient,id:string,email:string,name:string,role:'COLLECTOR'|'ADMIN',actorId:string,serviceAreaId?:string) {
  await db.user.create({data:{id,email:email.toLowerCase(),name,role,collector:role==='COLLECTOR'?{create:{serviceAreaId}}:undefined}});
  await db.auditLog.create({data:{actorId,action:'PROVISION_ROLE',entityType:'User',entityId:id,details:{role}}});
}
type Details={name:string;phone:string;areaId:string;actor:string;setup?:'recovery'};
async function createIdentity(email:string,password:string,details:Details) {
  const key=process.env.SUPABASE_SECRET_KEY,url=process.env.SUPABASE_URL;
  requireValue(key && url,'Collector creation requires backend Admin API configuration.',503);
  const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const {error,data}=await client.auth.admin.createUser({email,password,email_confirm:true,app_metadata:{ecoloop_collector:details}});
  requireValue(!error && data.user,'Cannot create account. Check for an existing email or retry.',error?.status===429?429:409);
  return data.user.id;
}
export async function addCollector(actor:string,body:Input,create=createIdentity) {
  requireValue(typeof body==='object' && !('role' in body),'Roles cannot be selected.');
  const email=field(body.email,'email',254).toLowerCase();
  requireValue(body.setup===undefined || body.setup==='recovery' || body.setup==='manual','Choose a valid setup method.');
  const password=body.setup==='recovery' ? randomBytes(36).toString('base64url') : body.password;
  requireValue(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),'Enter a valid email.');
  requireValue(typeof password==='string' && password.length>=14 && Buffer.byteLength(password)<=72,'Choose a password of 14–72 bytes.');
  const details: Details={actor,name:field(body.name,'name'),phone:field(body.phone,'phone',20),areaId:uuid(body.areaId),...(body.setup==='recovery' && {setup:'recovery' as const})};
  requireValue(/^\+?[\d ()-]{7,19}$/.test(details.phone)&&details.phone.replace(/\D/g,'').length>=7,'Enter a valid phone number.');
  requireValue(await prisma.serviceArea.count({where:{id:details.areaId,active:true}}),'Choose an active area.');
  requireValue(!await prisma.user.count({where:{email:{equals:email,mode:'insensitive'}}}),'Email already has an EcoLoop profile.',409);
  const [existing]=await prisma.$queryRaw<{id:string;marker:Details|null}[]>`SELECT id,raw_app_meta_data->'ecoloop_collector' AS marker FROM auth.users WHERE lower(email)=${email}`;
  if(existing) requireValue(existing.marker && Object.entries(details).every(([k,v])=>existing.marker![k as keyof Details]===v),'Email belongs to another account.',409);
  const id=existing?.id ?? await create(email,password,details);
  await transact(async db=>{
    requireValue(await db.serviceArea.count({where:{id:details.areaId,active:true}}),'Service area unavailable.',409);
    const [verified]=await db.$queryRaw<{id:string}[]>`SELECT id FROM auth.users WHERE id=${id}::uuid AND lower(email)=${email} AND email_confirmed_at IS NOT NULL AND NOT is_anonymous AND raw_app_meta_data->'ecoloop_collector'=${JSON.stringify(details)}::jsonb`;
    requireValue(verified,'Confirmed collector identity unavailable in this database. Verify project configuration and retry with the original details.',409);
    await staffProfile(db,id,email,details.name,'COLLECTOR',actor,details.areaId);
  });
}
