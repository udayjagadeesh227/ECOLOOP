import '../env.js';

const [id, role, ...nameParts] = process.argv.slice(2);
const name = nameParts.join(' ').trim();
if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id ?? '') ||
    (role !== 'ADMIN' && role !== 'COLLECTOR') || !name || name.length > 100) {
  console.error('Usage: provision <Supabase user UUID> <ADMIN|COLLECTOR> <name>');
  process.exit(1);
}

const { prisma } = await import('../db/prisma.js');

try {
  await prisma.$transaction(async (db) => {
    const [identity] = await db.$queryRaw<{ email: string }[]>`
      SELECT email FROM auth.users WHERE id = ${id}::uuid
        AND email_confirmed_at IS NOT NULL AND email IS NOT NULL AND NOT is_anonymous
    `;
    if (!identity) throw new Error('Create and confirm the user in this Supabase project first.');
    const existing = await db.user.findUnique({ where: { id } });
    if (existing?.role === role) return;
    if (existing) throw new Error('This identity already has a different EcoLoop role. Use a fresh identity.');
    await db.user.create({
      data: {
        id,
        name,
        email: identity.email.toLowerCase(),
        role,
        collector: role === 'COLLECTOR' ? { create: {} } : undefined,
        auditLogs: { create: { action: 'PROVISION_ROLE', entityType: 'User', entityId: id, details: { role } } },
      },
    });
  });
  console.log(`EcoLoop ${role} account is ready.`);
} catch (error) {
  const safeMessages = [
    'Create and confirm the user in this Supabase project first.',
    'This identity already has a different EcoLoop role. Use a fresh identity.',
  ];
  const message = error instanceof Error && safeMessages.includes(error.message)
    ? error.message
    : 'Provisioning failed. Check the migration, database privileges and account email.';
  console.error(message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
