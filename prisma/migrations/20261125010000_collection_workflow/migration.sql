BEGIN;
-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "PickupStatus" ADD VALUE 'ACCEPTED';
ALTER TYPE "PickupStatus" ADD VALUE 'IN_PROGRESS';

-- AlterTable
ALTER TABLE "ServiceArea" ADD COLUMN     "eveningTime" TEXT NOT NULL DEFAULT '17:00',
ADD COLUMN     "morningTime" TEXT NOT NULL DEFAULT '08:00',
ADD COLUMN     "scheduleAnchor" DATE NOT NULL DEFAULT '2026-01-01'::date;

-- AlterTable
ALTER TABLE "HouseholdProfile" ADD COLUMN     "phone" TEXT;

-- AlterTable
ALTER TABLE "PickupBooking" ADD COLUMN     "additional" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "dry" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "wet" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "PickupBooking" ADD CONSTRAINT "PickupBooking_has_waste" CHECK (dry OR wet);
-- Keep a collection ledger entry even when fractional points round down to zero.
ALTER TABLE "RewardTransaction" DROP CONSTRAINT "RewardTransaction_source_and_direction";
ALTER TABLE "RewardTransaction" ADD CONSTRAINT "RewardTransaction_source_and_direction" CHECK (
  ("kind" = 'COLLECTION_CREDIT' AND "collectionId" IS NOT NULL AND "redemptionId" IS NULL AND "points" >= 0) OR
  ("kind" = 'REDEMPTION_DEBIT' AND "collectionId" IS NULL AND "redemptionId" IS NOT NULL AND "points" < 0) OR
  ("kind" = 'REFUND' AND "collectionId" IS NULL AND "redemptionId" IS NOT NULL AND "points" > 0)
);
COMMIT;