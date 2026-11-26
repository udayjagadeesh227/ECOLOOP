import '../env.js';
import { prisma } from '../db/prisma.js';
import { transact } from '../services/operations.js';

import { monthDate, periodOf, refreshProgress } from '../services/gamification.js';

export async function setupDemo() {
  const month = monthDate(periodOf());
  await transact(async db => {
    await db.serviceArea.upsert({ where: { name: 'EcoLoop Demo Area' }, create: { name: 'EcoLoop Demo Area' }, update: {} });
    for (const kind of ['DRY','WET'] as const) {
      const category = await db.wasteCategory.upsert({ where: { kind }, update: {}, create: { kind } });
      if (!(await db.wastePointRate.count({ where: { categoryId: category.id } }))) {
        await db.wastePointRate.create({ data: { categoryId: category.id, effectiveAt: new Date(0), pointsPerKg: kind === 'DRY' ? 10 : 5 } });
      }
    }
    await db.monthlyTarget.upsert({where:{month},update:{},create:{month,targetKg:10,dryKg:5,wetKg:5,dryBonus:25,wetBonus:15}});
    const badges = [
      ['first-step','First Step','Complete your first collection.','COLLECTIONS',1],
      ['eco-starter','Eco Starter','Collect 5 kg in total.','TOTAL_KG',5],
      ['green-champion','Green Champion','Collect 25 kg in total.','TOTAL_KG',25],
      ['recycling-hero','Recycling Hero','Collect 50 kg in total.','TOTAL_KG',50],
      ['consistency-star','Consistency Star','Complete five consecutive regular pickups.','STREAK',5],
      ['target-achiever','Target Achiever','Complete a monthly target.','TARGETS',1],
    ] as const;
    for (const [code,name,description,metric,threshold] of badges)
      await db.achievement.upsert({where:{code},create:{code,name,description,metric,threshold},update:{}});
    for (const [code,name,description,type,pointsCost] of [
      ['cloth-bag','Reusable cloth bag','One reusable shopping bag.','PRODUCT',50],
      ['discount','Refill discount','A demonstration refill discount voucher.','DISCOUNT',75],
      ['sim-credit','Simulated cash reward','Demo value only. No money is transferred.','SIMULATED_CASH',100],
    ] as const) await db.rewardProduct.upsert({where:{code},create:{code,name,description,type,pointsCost,stock:10},update:{}});
  });
  const homes = await prisma.householdProfile.findMany({where:{addresses:{some:{pickups:{some:{status:'COMPLETED'}}}}},select:{userId:true}});
  for (const home of homes) await transact(db => refreshProgress(db,home.userId,month));
}

