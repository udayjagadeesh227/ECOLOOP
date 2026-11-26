import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import EmbeddedPostgres from 'embedded-postgres';
import type { Profile } from '../src/services/profiles.js';
import { slots, transition, quantity, pointsFor } from '../src/services/pickup-rules.js';

test('IST alternate days, slot cutoff, transitions and exact decimal rewards', () => {
  const area = { active: true, scheduleAnchor: new Date('2026-01-01Z'), morningTime: '08:00', eveningTime: '17:00' };
  const atMorning = new Date('2026-01-01T02:30:00Z');
  assert.deepEqual(slots(area, false, atMorning).slice(0,2), ['2026-01-01T11:30:00.000Z','2026-01-03T02:30:00.000Z']);
  assert.equal(slots(area, true, atMorning)[1], '2026-01-02T02:30:00.000Z');
  assert.deepEqual(slots({...area,active:false},false), []);
  assert.throws(() => transition('COMPLETED','ASSIGNED'));
  assert.throws(() => transition('BOOKED','COMPLETED'));
  for (const n of [-1, Infinity, NaN, '0.0001', 101]) assert.throws(() => quantity(n,100));
  assert.equal(pointsFor([{ kilograms: quantity('0.99',100), pointsPerKg: quantity(10,100) },
    { kilograms: quantity('0.02',100), pointsPerKg: quantity(5,100) }]),10);
});

test('isolated PostgreSQL workflows, migration compatibility and wallet integrity', async t => {
  const probe = createServer().listen(0,'127.0.0.1');
  await once(probe,'listening');
  const address = probe.address();
  assert(address && typeof address === 'object');
  const port = address.port;
  await new Promise(resolve => probe.close(resolve));
  const password = randomUUID();
  const cluster = new EmbeddedPostgres({
    databaseDir: await mkdtemp(join(tmpdir(),'ecoloop-test-')), port, password, persistent:false,
    autoRehydrateSymlinks:true, onLog: () => {}, postgresFlags:['-h','127.0.0.1'],
  });
  await cluster.initialise();
  await cluster.start();
  // Override before importing any application module that constructs Prisma Client.
  process.env.DATABASE_URL = 'postgresql://postgres:' + password + '@127.0.0.1:' + port + '/postgres';
  const client = cluster.getPgClient();
  const { prisma } = await import('../src/db/prisma.js');
  try {
    await client.connect();
    await client.query('CREATE ROLE anon; CREATE ROLE authenticated;');
    for (const name of ['20261125000000_phase2_initial','20261125010000_collection_workflow']) {
      await client.query(await readFile(new URL('../../../prisma/migrations/' + name + '/migration.sql',import.meta.url),'utf8'));
    }
    await t.test('incremental migration preserves legacy configuration, roles, balances and requests', async () => {
      const [id,product,redemption,badge,feedback] = Array.from({length:5},()=>randomUUID());
      await client.query('INSERT INTO "User"(id,email,name,role,"updatedAt") VALUES ($1,$2,$3,$4,now())',[id,'legacy@example.invalid','Legacy fixture','HOUSEHOLD']);
      await client.query('INSERT INTO "HouseholdProfile"("userId","qrIdentifier") VALUES ($1,$2)',[id,randomUUID()]);
      await client.query('INSERT INTO "RewardWallet"("householdId",balance,"updatedAt") VALUES ($1,75,now())',[id]);
      await client.query('INSERT INTO "RewardProduct"(id,name,description,"pointsCost",stock) VALUES ($1,$2,$3,5,3)',[product,'Existing reward','Original']);
      await client.query('INSERT INTO "RedemptionRequest"(id,"walletId","productId","pointsCost","updatedAt") VALUES ($1,$2,$3,5,now())',[redemption,id,product]);
      await client.query('INSERT INTO "RewardTransaction"(id,"walletId","redemptionId",kind,points) VALUES ($1,$2,$3,$4,-5)',[randomUUID(),id,redemption,'REDEMPTION_DEBIT']);
      await client.query('INSERT INTO "Achievement"(id,code,name,description) VALUES ($1,$2,$3,$4)',[badge,'legacy','Legacy badge','Original']);
      await client.query('INSERT INTO "HouseholdAchievement"("householdId","achievementId") VALUES ($1,$2)',[id,badge]);
      await client.query('INSERT INTO "Feedback"(id,"authorId",kind,message,"resolvedAt") VALUES ($1,$2,$3,$4,now())',[feedback,id,'FEEDBACK','Original']);
      await client.query('INSERT INTO "MonthlyTarget"(month,"targetKg") VALUES ($1,18)',['2000-01-01']);
      await client.query(await readFile(new URL('../../../prisma/migrations/20261126000000_gamification/migration.sql',import.meta.url),'utf8'));
      assert.equal((await prisma.rewardWallet.findUniqueOrThrow({where:{householdId:id}})).balance,75);
      assert.equal((await prisma.rewardTransaction.findFirstOrThrow({where:{walletId:id}})).points,-5);
      assert.equal((await prisma.redemptionRequest.findUniqueOrThrow({where:{id:redemption}})).rewardName,'Existing reward');
      assert.equal((await prisma.user.findUniqueOrThrow({where:{id}})).role,'HOUSEHOLD');
      assert.equal(await prisma.householdAchievement.count({where:{householdId:id}}),1);
      assert.equal((await prisma.feedback.findUniqueOrThrow({where:{id:feedback}})).status,'CLOSED');
      const oldTarget=await prisma.monthlyTarget.findUniqueOrThrow({where:{month:new Date('2000-01-01Z')}});
      assert.equal(oldTarget.configured,false);assert.equal(oldTarget.targetKg.toString(),'18');
      const { rows }=await client.query("SELECT count(*)::int AS total, bool_and(relrowsecurity) AS secured FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='r'");
      assert.deepEqual(rows[0],{total:25,secured:true});
    });
    const { setupDemo } = await import('../src/scripts/demo.js');
    await setupDemo(); await setupDemo();
    assert.equal(await prisma.wastePointRate.count(),2);
    assert.equal(await prisma.serviceArea.count(),1);
    const area = await prisma.serviceArea.findFirstOrThrow();
    const users: Record<string,Profile> = {};
    for (const [name, role] of Object.entries({ home:'HOUSEHOLD', neighbor:'HOUSEHOLD', staff:'ADMIN', driver:'COLLECTOR', other:'COLLECTOR' } as const)) {
      users[name] = await prisma.user.create({ data: { id:randomUUID(), role, name, email:name+'@example.invalid',
        ...(role==='HOUSEHOLD' && {household:{create:{wallet:{create:{}}}}}),
        ...(role==='COLLECTOR' && {collector:{create:{}}}),
      } });
    }
    const { createApp } = await import('../src/app.js');
    const { resolveProfile } = await import('../src/services/profiles.js');
    const newcomer = { id: randomUUID(), email: 'new@example.invalid', email_confirmed_at: new Date().toISOString(),
      user_metadata: { name: 'New household', ecoloop_signup: 'household' } };
    const server = createApp(async (token, allowSignup) => {
      if (token === 'new') return resolveProfile(newcomer, allowSignup);
      assert(users[token]);
      return users[token];
    }).listen(0,'127.0.0.1');
    await once(server,'listening');
    const listen = server.address();
    assert(listen && typeof listen==='object');
    async function request(user:string, path:string, body?:Record<string,unknown>, expected: number | number[] = 200) {
      const r = await fetch('http://127.0.0.1:'+listen.port+'/api/'+path,{method:body?'POST':'GET',headers:{
        Authorization:'Bearer '+user,'Content-Type':'application/json',
      },body:body?JSON.stringify(body):undefined});
      const json=await r.json();
      if (Array.isArray(expected)) {
        assert(expected.includes(r.status), path + ' returned ' + r.status);
        return r.status;
      }
      assert.equal(r.status,expected,path+' '+JSON.stringify(json.message));
      return json;
    }
    try {
      for (const [account, role] of Object.entries({home:'household', driver:'collector', staff:'admin'})) {
        for (const portal of ['household','collector','admin']) {
          await request(account,'auth/portals/'+portal,{},portal===role?200:403);
        }
      }
      await request('new','auth/portals/collector',{},403);
      await request('new','auth/portals/admin',{},403);
      await request('new','auth/me',undefined,403);
      assert.equal(await prisma.user.count({where:{id:newcomer.id}}),0);
      await request('new','auth/portals/household',{});
      await request('new','auth/portals/household',{});
      assert.equal((await prisma.user.findUniqueOrThrow({where:{id:newcomer.id}})).role,'HOUSEHOLD');
      assert.equal(await prisma.rewardWallet.count({where:{householdId:newcomer.id}}),1);
      await request('home','admin/workspace',undefined,403);
      await request('driver','admin/rates',{kind:'DRY',pointsPerKg:99},403);
      await request('staff','admin/collectors/'+users.driver.id+'/area',{areaId:area.id});
      await request('home','household/profile',{name:'Test Home',phone:'9876500000',areaId:area.id,line1:'Example street',city:'Pune',postalCode:'411001'});
      const home=await request('home','household/workspace');
      const booking={additional:false,dry:true,wet:true,scheduledAt:home.regularSlots[0]};
      const book = () => request('home','household/pickups',booking,[200,409]);
      assert.deepEqual((await Promise.all([book(), book()])).sort(), [200,409]);
      assert.equal(await prisma.pickupBooking.count(),1);
      await request('home','household/pickups',booking,409);
      await request('home','household/pickups',{...booking,scheduledAt:'2000-01-01T00:00:00Z'},400);
      const pickup=await prisma.pickupBooking.findFirstOrThrow();
      const path='pickups/'+pickup.id+'/';
      await request('neighbor','household/'+path+'cancel',{},404);
      await request('home','household/'+path+'reschedule',{...booking,scheduledAt:home.regularSlots[1]});
      await request('staff','admin/'+path+'assign',{collectorId:users.driver.id});
      await request('other','collector/'+path+'accept',{},404);
      const assigned=await request('driver','collector/workspace');
      assert.equal(assigned.bookings.length,1);
      assert(!JSON.stringify(assigned).includes(home.home.qrIdentifier));
      await request('driver','collector/'+path+'start',{},409);
      await request('driver','collector/'+path+'accept',{});
      await request('driver','collector/'+path+'start',{});
      const payload={qrIdentifier:home.home.qrIdentifier,dryKg:'1.275',wetKg:'0.500'};
      await request('driver','collector/'+path+'complete',{...payload,qrIdentifier:randomUUID()},409);
      await request('driver','collector/'+path+'complete',{...payload,wetKg:-1},400);
      const complete = () => request('driver','collector/'+path+'complete',payload,[200,409]);
      assert.deepEqual((await Promise.all([complete(), complete()])).sort(), [200,409]);
      await request('driver','collector/'+path+'complete',payload,409);
      assert.equal(await prisma.collectionRecord.count(),1);
      assert.equal(await prisma.rewardTransaction.count({where:{walletId:users.home.id}}),1);
      assert.equal(await prisma.notification.count({where:{title:'Collection complete'}}),1);
      await request('staff','admin/rates',{kind:'DRY',pointsPerKg:20});
      const after=await request('home','household/workspace');
      assert.equal(after.home.wallet.balance,15);
      assert.equal(after.transactions[0].points,15);
      assert.equal(after.bookings[0].assignment.collection.weights.find((w:{category:{kind:string}})=>w.category.kind==='DRY').rate.pointsPerKg,'10');
      assert.equal(after.bookings[0].history.at(-1).status,'COMPLETED');
      await request('home','household/pickups',{...booking,additional:true,scheduledAt:after.extraSlots[0]});
      const extra=await prisma.pickupBooking.findFirstOrThrow({where:{additional:true}});
      await request('home','household/pickups/'+extra.id+'/cancel',{});
      assert.equal((await prisma.pickupBooking.findUniqueOrThrow({where:{id:extra.id}})).status,'CANCELLED');
      async function startAdditional() {
        await request('home','household/pickups',{...booking,additional:true,dry:false,scheduledAt:after.extraSlots[0]});
        const next = await prisma.pickupBooking.findFirstOrThrow({where:{status:'BOOKED'}});
        const action = 'pickups/'+next.id+'/';
        await request('staff','admin/'+action+'assign',{collectorId:users.driver.id});
        await request('driver','collector/'+action+'accept',{});
        await request('driver','collector/'+action+'start',{});
        return { next, action };
      }
      const missed = await startAdditional();
      await request('driver','collector/'+missed.action+'missed',{reason:'No answer'},409);
      // Move only this isolated fixture to a past slot to exercise missed appointments.
      await prisma.pickupBooking.update({where:{id:missed.next.id},data:{scheduledAt:new Date(Date.now()-60000)}});
      await request('driver','collector/'+missed.action+'missed',{reason:'No answer'});
      assert.equal((await prisma.missedAppointment.findUniqueOrThrow({where:{pickupId:missed.next.id}})).reason,'No answer');
      const small = await startAdditional();
      await request('driver','collector/'+small.action+'complete',{...payload,wetKg:'0.001'},400);
      await request('driver','collector/'+small.action+'complete',{...payload,dryKg:0,wetKg:'0.001'});
      assert.equal((await prisma.rewardTransaction.findFirstOrThrow({where:{points:0}})).walletId,users.home.id);
      assert.equal((await prisma.rewardWallet.findUniqueOrThrow({where:{householdId:users.home.id}})).balance,15);
      await (await import('./phase5-checks.js')).phase5Checks(t,request,users.home.id,users.driver.id);
    } finally {
      await new Promise(resolve => server.close(resolve));
    }
  } finally { await prisma.$disconnect(); await client.end(); await cluster.stop(); }
});

