import '../env.js';
import { prisma } from '../db/prisma.js';
import { transact } from '../services/operations.js';
import { upcomingReminders } from '../services/reminders.js';

try {
  console.log('Upcoming pickup reminders created:', await transact(db => upcomingReminders(db)));
} catch {
  console.error('Reminder processing failed. Check the database connection and migration status.');
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
