import '../env.js';
import { prisma } from '../db/prisma.js';
import { transact } from '../services/operations.js';

export async function setupDemo() {
  await transact(async db => {
    await db.serviceArea.upsert({ where: { name: 'EcoLoop Demo Area' }, create: { name: 'EcoLoop Demo Area' }, update: {} });
    for (const kind of ['DRY','WET'] as const) {
      const category = await db.wasteCategory.upsert({ where: { kind }, update: {}, create: { kind } });
      if (!(await db.wastePointRate.count({ where: { categoryId: category.id } }))) {
        await db.wastePointRate.create({ data: { categoryId: category.id, effectiveAt: new Date(0), pointsPerKg: kind === 'DRY' ? 10 : 5 } });
      }
    }
  });
}

