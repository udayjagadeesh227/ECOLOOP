BEGIN;

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "RewardKind" ADD VALUE 'DRY_BONUS';
ALTER TYPE "RewardKind" ADD VALUE 'WET_BONUS';
ALTER TYPE "RewardKind" ADD VALUE 'MONTH_PENALTY';

-- AlterEnum
ALTER TYPE "RedemptionStatus" ADD VALUE 'CANCELLED';

-- AlterTable
ALTER TABLE "RewardTransaction" ADD COLUMN     "period" DATE;

-- AlterTable
ALTER TABLE "MonthlyTarget" ADD COLUMN     "dryBonus" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "dryKg" DECIMAL(10,3) NOT NULL DEFAULT 5,
ADD COLUMN     "wetBonus" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "wetKg" DECIMAL(10,3) NOT NULL DEFAULT 5;

-- AlterTable
ALTER TABLE "MonthlyProgress" ADD COLUMN     "dryKg" DECIMAL(10,3) NOT NULL DEFAULT 0,
ADD COLUMN     "wetKg" DECIMAL(10,3) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Achievement" ADD COLUMN     "active" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "metric" TEXT NOT NULL DEFAULT 'COLLECTIONS',
ADD COLUMN     "threshold" DECIMAL(10,3) NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "MissedAppointment" ADD COLUMN     "reviewedAt" TIMESTAMP(3),
ADD COLUMN     "validation" TEXT NOT NULL DEFAULT 'PENDING';

-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "eventKey" TEXT;

-- AlterTable
ALTER TABLE "Feedback" ADD COLUMN     "category" TEXT NOT NULL DEFAULT 'Service-related complaint',
ADD COLUMN     "remarks" TEXT,
ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'OPEN';

-- AlterTable
ALTER TABLE "RewardProduct" ADD COLUMN     "code" TEXT,
ADD COLUMN     "rupeesPer100" DECIMAL(10,2) NOT NULL DEFAULT 10,
ADD COLUMN     "type" TEXT NOT NULL DEFAULT 'PRODUCT';

-- AlterTable
ALTER TABLE "RedemptionRequest" ADD COLUMN     "funding" JSONB,
ADD COLUMN     "rewardName" TEXT,
ADD COLUMN     "rewardType" TEXT,
ADD COLUMN     "simulatedRupees" DECIMAL(12,2);

-- CreateIndex
CREATE UNIQUE INDEX "RewardTransaction_walletId_kind_period_key" ON "RewardTransaction"("walletId", "kind", "period");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_eventKey_key" ON "Notification"("eventKey");

-- CreateIndex
CREATE UNIQUE INDEX "RewardProduct_code_key" ON "RewardProduct"("code");

-- Keep legacy totals and awards. Older achievement definitions had no eligibility rule.
ALTER TABLE "MonthlyTarget" ADD COLUMN configured BOOLEAN NOT NULL DEFAULT true;
-- Existing combined targets stay available for administrator review. Do not infer a dry/wet split.
UPDATE "MonthlyTarget" SET configured = false;
UPDATE "Achievement" SET active = false;
UPDATE "Feedback" SET status = 'CLOSED' WHERE "resolvedAt" IS NOT NULL;
UPDATE "Feedback" SET category = 'General feedback' WHERE kind = 'FEEDBACK';
UPDATE "RedemptionRequest" r SET "rewardName" = p.name, "rewardType" = p.type
FROM "RewardProduct" p WHERE r."productId" = p.id;

ALTER TABLE "RewardTransaction" DROP CONSTRAINT "RewardTransaction_source_and_direction";
ALTER TABLE "RewardTransaction" ADD CONSTRAINT "RewardTransaction_source_and_direction" CHECK (
  (period IS NULL AND (
    (kind::text = 'COLLECTION_CREDIT' AND "collectionId" IS NOT NULL AND "redemptionId" IS NULL AND points >= 0) OR
    (kind::text = 'REDEMPTION_DEBIT' AND "collectionId" IS NULL AND "redemptionId" IS NOT NULL AND points < 0) OR
    (kind::text = 'REFUND' AND "collectionId" IS NULL AND "redemptionId" IS NOT NULL AND points > 0))) OR
  (period IS NOT NULL AND extract(day FROM period) = 1 AND "collectionId" IS NULL AND "redemptionId" IS NULL AND
    ((kind::text IN ('DRY_BONUS','WET_BONUS') AND points >= 0) OR (kind::text = 'MONTH_PENALTY' AND points <= 0)))
);
ALTER TABLE "MonthlyTarget" ADD CHECK ("dryKg" > 0 AND "wetKg" > 0 AND "dryBonus" >= 0 AND "wetBonus" >= 0);
ALTER TABLE "MonthlyProgress" ADD CHECK ("dryKg" >= 0 AND "wetKg" >= 0);
ALTER TABLE "Achievement" ADD CHECK (threshold > 0 AND metric IN ('COLLECTIONS','TOTAL_KG','STREAK','TARGETS'));
ALTER TABLE "MissedAppointment" ADD CHECK (validation IN ('PENDING','HOUSEHOLD','EXCUSED'));
ALTER TABLE "Feedback" ADD CHECK (status IN ('OPEN','IN_REVIEW','RESOLVED','CLOSED'));
ALTER TABLE "RewardProduct" ADD CHECK (type IN ('PRODUCT','DISCOUNT','SIMULATED_CASH') AND "rupeesPer100" > 0);
COMMIT;
