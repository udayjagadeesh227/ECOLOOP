import { setupDemo } from './demo.js';
import { prisma } from '../db/prisma.js';

try {
  await setupDemo();
  console.log('Demo service area, rates, targets, achievements and rewards are ready.');
} catch {
  console.error('Demo setup failed. Check the database connection and migration status.');
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}

