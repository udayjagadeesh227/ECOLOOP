import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { TestContext } from 'node:test';
import { prisma } from '../src/db/prisma.js';
import { monthDate, monthRange, periodOf, streakOf } from '../src/services/gamification.js';
import { transact } from '../src/services/operations.js';
import { upcomingReminders } from '../src/services/reminders.js';
import { setupDemo } from '../src/scripts/demo.js';
import { availableLots, redeem } from '../src/services/redemptions.js';

type Request = (actor:string,path:string,body?:Record<string,unknown>,expected?:number|number[])=>Promise<any>;

export async function phase5Checks(t:TestContext, request:Request, walletId:string, collectorId:string) {
  const period=periodOf(), month=monthDate(period);
  await t.test('registered household and administrator dashboard GET routes',async()=>{
    const progress=await request('home','household/progress?month='+period);
    assert(progress.target && progress.streak && Array.isArray(progress.achievements));
    assert((await request('home','household/leaderboard?scope=month&month='+period)).own);
    for(const path of ['rewards','redemptions','feedback','notifications'])
      assert(Array.isArray(await request('home','household/'+path)),path);
    for(const path of ['targets','achievements','rewards','redemptions','misses','feedback'])
      assert(Array.isArray(await request('staff','admin/'+path)),path);
  });
  const address=await prisma.householdAddress.findFirstOrThrow({where:{householdId:walletId}});
  const wallet=async()=>(await prisma.rewardWallet.findUniqueOrThrow({where:{householdId:walletId}})).balance;
  const product=await prisma.rewardProduct.findFirstOrThrow({where:{code:'sim-credit'}});
  let expectedCost=product.pointsCost;
  const requestReward=(requestId:string,expected:number|number[]=200)=>request('home','household/redemptions',{requestId,productId:product.id,expectedCost},expected);
  async function configure(cost:number,stock:number) {
    const item=await prisma.rewardProduct.findUniqueOrThrow({where:{id:product.id}});
    await request('staff','admin/rewards',{...item,previousStock:item.stock,pointsCost:cost,stock,rupeesPer100:20});
    expectedCost=cost;
  }
  await t.test('role and ownership boundaries, private feedback and read state',async()=>{
    for(const path of ['targets','achievements','redemptions','rewards','feedback','misses'])
      await request('home','admin/'+path,undefined,403);
    await request('driver','household/feedback',undefined,403);
    await request('driver','admin/feedback',{},403);
    await request('home','household/feedback',{category:'Incorrect reward points',message:'Please review my collection.'});
    const [item]=await request('home','household/feedback');
    assert.deepEqual(await request('neighbor','household/feedback'),[]);
    await request('staff','admin/feedback/'+item.id,{status:'CLOSED',remarks:'Too early'},409);
    for(const status of ['IN_REVIEW','RESOLVED','CLOSED']) await request('staff','admin/feedback/'+item.id,{status,remarks:'Review '+status});
    assert.equal((await request('home','household/feedback'))[0].status,'CLOSED');
    const [note]=await request('home','household/notifications');
    assert.equal(note.readAt,null);
    await request('neighbor','household/notifications/'+note.id+'/read',{},404);
    await request('home','household/notifications/'+note.id+'/read',{});
    assert((await prisma.notification.findUniqueOrThrow({where:{id:note.id}})).readAt);
  });
  await t.test('Kolkata boundaries, duplicate target and badge prevention, idempotent demo',async()=>{
    assert.equal(periodOf(new Date('2026-11-30T18:29:59.999Z')),'2026-11');
    assert.equal(periodOf(new Date('2026-11-30T18:30:00.000Z')),'2026-12');
    const target={month:period,dryKg:1,wetKg:0.5,dryBonus:20,wetBonus:10};
    await Promise.all([request('staff','admin/targets',target,[200,409]),request('staff','admin/targets',target,[200,409])]);
    await request('staff','admin/targets',target);
    await setupDemo();await setupDemo();
    const view=await request('home','household/progress?month='+period);
    assert.equal(view.dryKg,'1.275');assert.equal(view.wetKg,'0.501');assert.equal(view.credits.length,2);
    assert.equal(view.streak.currentCount,1);
    assert.equal(view.achievements.filter((a:{awardedAt:string|null})=>a.awardedAt).length,2);
    assert.equal(await prisma.householdAchievement.count({where:{householdId:walletId}}),2);
    assert.equal(await wallet(),45);
    await request('staff','admin/targets',{...target,dryKg:10},409);
    await request('staff','admin/achievements',{code:'two-visits',name:'Two visits',description:'Two collections',metric:'COLLECTIONS',threshold:2,active:true});
    assert(await prisma.householdAchievement.findFirst({where:{householdId:walletId,achievement:{code:'two-visits'}}}));
    const board=await request('home','household/leaderboard?scope=month');
    assert.equal(board.own.points,45);assert.equal(board.own.rank,1);
    assert.deepEqual(Object.keys(board.own).sort(),['alias','mine','points','rank']);
    assert.deepEqual(board.leaders,(await request('home','household/leaderboard?scope=month')).leaders);
  });
  await t.test('concurrent spending, idempotency, stock and exactly-once refund',async()=>{
    await configure(30,5);
    await request('home','household/redemptions',{productId:product.id,requestId:randomUUID(),expectedCost:10},409);
    const ids=[randomUUID(),randomUUID()];
    assert.deepEqual((await Promise.all(ids.map(id=>requestReward(id,[200,409])))).sort(),[200,409]);
    const [r]=await request('home','household/redemptions');
    assert.equal(await wallet(),15);assert.equal(r.simulatedRupees,'6');
    await requestReward(r.id);
    assert.deepEqual(await request('neighbor','household/redemptions'),[]);
    await request('neighbor','household/redemptions/'+r.id+'/cancel',{},404);
    await Promise.all([0,1].map(()=>request('home','household/redemptions/'+r.id+'/cancel',{},[200,409])));
    await request('home','household/redemptions/'+r.id+'/cancel',{});
    assert.equal(await wallet(),45);assert.equal(await prisma.rewardTransaction.count({where:{redemptionId:r.id}}),2);
    assert.equal((await prisma.rewardProduct.findUniqueOrThrow({where:{id:product.id}})).stock,5);
    await configure(12,1);
    const attempts=await Promise.all([0,1].map(()=>requestReward(randomUUID(),[200,409])));
    assert.deepEqual(attempts.sort(),[200,409]);
    const fulfilled=await prisma.redemptionRequest.findFirstOrThrow({where:{walletId,status:'PENDING'}});
    await request('staff','admin/redemptions/'+fulfilled.id,{status:'FULFILLED'},409);
    for(const status of ['APPROVED','FULFILLED']) await request('staff','admin/redemptions/'+fulfilled.id,{status});
    await request('staff','admin/redemptions/'+fulfilled.id,{status:'REJECTED'},409);
    assert.equal(await wallet(),33);
  });
  await t.test('four validated misses protect prior earnings, reservations, fulfillment and later credits',async()=>{
    const previousInstant=new Date(+monthRange(month).gte-1);
    const priorMonth=monthDate(periodOf(previousInstant));
    const priorPickup=await prisma.pickupBooking.create({data:{addressId:address.id,additional:true,status:'COMPLETED',scheduledAt:previousInstant,
      assignment:{create:{collectorId,collection:{create:{collectedAt:previousInstant,rewardCredit:{create:{walletId,kind:'COLLECTION_CREDIT',points:70}}}}}}}});
    await prisma.rewardWallet.update({where:{householdId:walletId},data:{balance:{increment:70}}});
    assert.equal((await request('home','household/leaderboard?month='+periodOf(previousInstant))).own.points,70);
    assert.equal((await request('home','household/leaderboard?scope=all')).own.points,115);
    assert(priorPickup.additional && +priorMonth < +month);
    await configure(10,3);
    const pending=randomUUID();await requestReward(pending);
    assert.equal(await wallet(),93);
    // Pickups are independent fixtures. Scheduled month, not review time, determines the count.
    async function miss(scheduledAt:Date,additional:boolean) {
      return prisma.pickupBooking.create({data:{addressId:address.id,scheduledAt,additional,status:'MISSED',missed:{create:{reason:'Fixture report'}}}});
    }
    const outside=await miss(previousInstant,true);
    await request('staff','admin/misses/'+outside.id,{validation:'HOUSEHOLD',remarks:'Previous month'});
    const excused=await miss(monthRange(month).gte,false);
    await request('staff','admin/misses/'+excused.id,{validation:'EXCUSED',remarks:'Agency issue'});
    const review={validation:'HOUSEHOLD',remarks:'Administrator verified household absence'};
    for(let i=0;i<5;i++){
      const row=await miss(new Date(+monthRange(month).gte+i+10),i!==3);
      await request('staff','admin/misses/'+row.id,review);
      await request('staff','admin/misses/'+row.id,review);
      assert.equal(await wallet(),i<3?93:70);
    }
    const penalty=await prisma.rewardTransaction.findUniqueOrThrow({where:{walletId_kind_period:{walletId,period:month,kind:'MONTH_PENALTY'}}});
    assert.equal(penalty.points,-23);
    assert.equal(await prisma.auditLog.count({where:{action:'MONTH_PENALTY',entityId:penalty.id}}),1);
    await request('staff','admin/redemptions/'+pending,{status:'REJECTED'});
    await request('staff','admin/redemptions/'+pending,{status:'REJECTED'});
    assert.equal(await wallet(),80);
    const later=await prisma.pickupBooking.create({data:{addressId:address.id,scheduledAt:new Date(),additional:true,status:'IN_PROGRESS',assignment:{create:{collectorId}}}});
    const household=await prisma.householdProfile.findUniqueOrThrow({where:{userId:walletId}});
    await request('driver','collector/pickups/'+later.id+'/complete',{dryKg:1,wetKg:0,qrIdentifier:household.qrIdentifier});
    assert.equal(await wallet(),100);
    assert.equal((await prisma.rewardTransaction.aggregate({where:{walletId},_sum:{points:true}}))._sum.points,100);
  });
  await t.test('collection-driven awards, regular streak reset, product and discount redemption',async()=>{
    await request('neighbor','household/profile',{name:'Neighbour',phone:'9999999999',areaId:address.areaId,line1:'Fixture street',city:'Pune',postalCode:'411001'});
    const { home }=await request('neighbor','household/workspace');
    const neighbor=await prisma.householdProfile.findUniqueOrThrow({where:{qrIdentifier:home.qrIdentifier}});
    const otherAddress=await prisma.householdAddress.findFirstOrThrow({where:{householdId:neighbor.userId}});
    let time=Date.now()-60000;
    async function pickup(additional:boolean,status:'COMPLETED'|'MISSED'|'CANCELLED',validation?:string) {
      const row=await prisma.pickupBooking.create({data:{additional,addressId:otherAddress.id,scheduledAt:new Date(time++),
        status:status==='COMPLETED'?'IN_PROGRESS':status,assignment:{create:{collectorId}},
        ...(status==='MISSED' && {missed:{create:{reason:'Test appointment'}}})}});
      if(status==='COMPLETED') await request('driver','collector/pickups/'+row.id+'/complete',{qrIdentifier:home.qrIdentifier,dryKg:1.25,wetKg:0.2});
      if(validation) await request('staff','admin/misses/'+row.id,{validation,remarks:'Verified fixture'});
    }
    await pickup(false,'COMPLETED');await pickup(true,'COMPLETED');await pickup(false,'MISSED','EXCUSED');await pickup(false,'CANCELLED');
    await pickup(false,'MISSED');await pickup(true,'MISSED','HOUSEHOLD');
    for(let i=0;i<4;i++) await pickup(false,'COMPLETED');
    let view=await request('neighbor','household/progress');
    assert.equal(view.streak.currentCount,5);assert.equal(view.streak.longestCount,5);
    assert.equal(view.credits.length,2);assert(view.achievements.find((a:{code:string})=>a.code==='consistency-star').awardedAt);
    await pickup(false,'MISSED','HOUSEHOLD');
    view=await request('neighbor','household/progress');assert.equal(view.streak.currentCount,0);assert.equal(view.streak.longestCount,5);
    for(const code of ['cloth-bag','discount']) {
      const p=await prisma.rewardProduct.findUniqueOrThrow({where:{code}});
      const id=randomUUID(),body={requestId:id,productId:p.id,expectedCost:p.pointsCost};
      const results=await Promise.all([0,1].map(()=>request('neighbor','household/redemptions',body,[200,409])));
      assert(results.includes(200));await request('neighbor','household/redemptions',body);
      const stored=await prisma.redemptionRequest.findUniqueOrThrow({where:{id}});
      assert.equal(stored.rewardType,p.type);assert.equal(stored.simulatedRupees,null);
      assert.equal(await prisma.rewardTransaction.count({where:{redemptionId:id,kind:'REDEMPTION_DEBIT'}}),1);
      await request('neighbor','household/redemptions/'+id+'/cancel',{});
    }
  });
  await t.test('ambiguous legacy spending stays protected across refunds and zero-point penalties',async()=>{
    // The migrated fixture has an 80-point opening balance and an unallocated 5-point debit.
    const legacy=await prisma.user.findUniqueOrThrow({where:{email:'legacy@example.invalid'}});
    const id=legacy.id;
    const older=monthDate(periodOf(new Date(+monthRange(month).gte-1)));
    const historic=await prisma.redemptionRequest.create({data:{walletId:id,productId:product.id,pointsCost:150}});
    await prisma.rewardTransaction.createMany({data:[
      {walletId:id,kind:'DRY_BONUS',points:100,period:older},{walletId:id,kind:'DRY_BONUS',points:100,period:month},
      {walletId:id,kind:'REDEMPTION_DEBIT',points:-150,redemptionId:historic.id},
    ]});
    await prisma.rewardWallet.update({where:{householdId:id},data:{balance:{increment:50}}});
    await configure(125,2);
    const newRequest=randomUUID();
    await transact(db=>redeem(db,id,product.id,newRequest,125));
    const recorded=await prisma.redemptionRequest.findUniqueOrThrow({where:{id:newRequest}});
    assert.deepEqual(recorded.funding,{unattributed:125});
    await request('staff','admin/redemptions/'+historic.id,{status:'REJECTED'});
    assert.equal((await availableLots(prisma,id)).lots[period],0);
    const addr=await prisma.householdAddress.create({data:{householdId:id,areaId:address.areaId,label:'Home',line1:'Test',city:'Pune',postalCode:'411001'}});
    for(let i=0;i<5;i++){
      const row=await prisma.pickupBooking.create({data:{addressId:addr.id,additional:true,status:'MISSED',scheduledAt:new Date(+monthRange(month).gte+i),missed:{create:{reason:'Fixture'}}}});
      await request('staff','admin/misses/'+row.id,{validation:'HOUSEHOLD',remarks:'Verified fixture'});
    }
    assert.equal((await prisma.rewardTransaction.findUniqueOrThrow({where:{walletId_kind_period:{walletId:id,kind:'MONTH_PENALTY',period:month}}})).points,0);
    assert.equal((await prisma.rewardWallet.findUniqueOrThrow({where:{householdId:id}})).balance,150);
    await request('staff','admin/redemptions/'+newRequest,{status:'REJECTED'});
    assert.equal((await availableLots(prisma,id)).lots[period],95);
  });
  await t.test('scheduled-order streaks and duplicate-free reminders',async()=>{
    const statuses=['COMPLETED','COMPLETED','MISSED','COMPLETED'];
    const scheduledAt=new Date();
    assert.deepEqual(streakOf(statuses.map(status=>({status,scheduledAt}))),{currentCount:1,longestCount:2,lastCollectedAt:scheduledAt});
    const now=new Date();
    const row=await prisma.pickupBooking.create({data:{addressId:address.id,scheduledAt:new Date(+now+3600000)}});
    const run=()=>transact(db=>upcomingReminders(db,now));
    assert((await run())>=1);assert.equal(await run(),0);
    const filter={eventKey:{startsWith:'reminder:'+row.id+':'}};
    assert.equal(await prisma.notification.count({where:filter}),1);
    await prisma.pickupBooking.update({where:{id:row.id},data:{scheduledAt:new Date(+now+7200000)}});
    assert.equal(await run(),1);assert.equal(await run(),0);
    assert.equal(await prisma.notification.count({where:filter}),2);
  });
}
