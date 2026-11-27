import type { User as Identity } from '@supabase/supabase-js';
import { HttpError } from '../http.js';
import { Prisma } from '../generated/prisma/client.js';

const select = { id: true, name: true, email: true, role: true } as const;
export type Profile = Prisma.UserGetPayload<{ select: typeof select }>;

type ProfileIdentity = Pick<Identity, 'id' | 'email' | 'email_confirmed_at' | 'is_anonymous' | 'user_metadata'>;
export async function resolveProfile(identity: ProfileIdentity, allowHouseholdSignup = false): Promise<Profile> {
  const email = identity.email?.toLowerCase();
  if (!email || !identity.email_confirmed_at || identity.is_anonymous) {
    throw new HttpError(403, 'A confirmed email is required.');
  }

  const { prisma } = await import('../db/prisma.js');
  const existing = await prisma.user.findUnique({ where: { id: identity.id }, select });
  if (existing) return existing;

  const displayName = identity.user_metadata?.name;
  // Earlier public registrations supplied a name before the signup marker existed.
  const householdSignup = identity.user_metadata?.ecoloop_signup === 'household'
    || (typeof displayName === 'string' && displayName.trim().length > 0);
  if (!allowHouseholdSignup || !householdSignup || ('app_metadata' in identity && (identity.app_metadata as Identity['app_metadata'])?.ecoloop_collector)) {
    throw new HttpError(403, 'This account has no EcoLoop profile. Staff accounts must be provisioned by an administrator.');
  }
  const name = typeof displayName === 'string' ? displayName.trim().slice(0, 100) : '';
  try {
    return await prisma.user.create({
      data: {
        id: identity.id,
        email,
        name: name || email.split('@')[0],
        role: 'HOUSEHOLD',
        household: { create: { wallet: { create: {} } } },
      },
      select,
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const concurrentProfile = await prisma.user.findUnique({ where: { id: identity.id }, select });
      if (concurrentProfile) return concurrentProfile;
      throw new HttpError(409, 'This email is already linked to an EcoLoop profile.');
    }
    throw error;
  }
}

export async function householdProfile(userId: string) {
  const { prisma } = await import('../db/prisma.js');
  return prisma.householdProfile.findUnique({
    where: { userId },
    select: { qrIdentifier: true, wallet: { select: { balance: true } } },
  });
}

export async function collectorProfile(userId: string) {
  const { prisma } = await import('../db/prisma.js');
  return prisma.collectorProfile.findUnique({
    where: { userId },
    select: { serviceArea: { select: { name: true } } },
  });
}
