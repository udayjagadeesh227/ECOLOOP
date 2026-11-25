BEGIN;

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('HOUSEHOLD', 'COLLECTOR', 'ADMIN');

-- CreateEnum
CREATE TYPE "PickupStatus" AS ENUM ('BOOKED', 'ASSIGNED', 'COMPLETED', 'CANCELLED', 'MISSED');

-- CreateEnum
CREATE TYPE "WasteKind" AS ENUM ('DRY', 'WET');

-- CreateEnum
CREATE TYPE "RewardKind" AS ENUM ('COLLECTION_CREDIT', 'REDEMPTION_DEBIT', 'REFUND');

-- CreateEnum
CREATE TYPE "RedemptionStatus" AS ENUM ('PENDING', 'APPROVED', 'FULFILLED', 'REJECTED');

-- CreateEnum
CREATE TYPE "FeedbackKind" AS ENUM ('COMPLAINT', 'FEEDBACK');

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'HOUSEHOLD',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServiceArea" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ServiceArea_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HouseholdProfile" (
    "userId" UUID NOT NULL,
    "qrIdentifier" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HouseholdProfile_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "HouseholdAddress" (
    "id" UUID NOT NULL,
    "householdId" UUID NOT NULL,
    "areaId" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "line1" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "postalCode" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HouseholdAddress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CollectorProfile" (
    "userId" UUID NOT NULL,
    "serviceAreaId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CollectorProfile_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "WasteCategory" (
    "id" UUID NOT NULL,
    "kind" "WasteKind" NOT NULL,

    CONSTRAINT "WasteCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WastePointRate" (
    "id" UUID NOT NULL,
    "categoryId" UUID NOT NULL,
    "pointsPerKg" DECIMAL(10,3) NOT NULL,
    "effectiveAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WastePointRate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PickupBooking" (
    "id" UUID NOT NULL,
    "addressId" UUID NOT NULL,
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "status" "PickupStatus" NOT NULL DEFAULT 'BOOKED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PickupBooking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CollectorAssignment" (
    "pickupId" UUID NOT NULL,
    "collectorId" UUID NOT NULL,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CollectorAssignment_pkey" PRIMARY KEY ("pickupId")
);

-- CreateTable
CREATE TABLE "PickupStatusHistory" (
    "id" UUID NOT NULL,
    "pickupId" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "status" "PickupStatus" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PickupStatusHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CollectionRecord" (
    "id" UUID NOT NULL,
    "pickupId" UUID NOT NULL,
    "collectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CollectionRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CollectionWeight" (
    "collectionId" UUID NOT NULL,
    "categoryId" UUID NOT NULL,
    "rateId" UUID NOT NULL,
    "kilograms" DECIMAL(10,3) NOT NULL,

    CONSTRAINT "CollectionWeight_pkey" PRIMARY KEY ("collectionId","categoryId")
);

-- CreateTable
CREATE TABLE "RewardWallet" (
    "householdId" UUID NOT NULL,
    "balance" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RewardWallet_pkey" PRIMARY KEY ("householdId")
);

-- CreateTable
CREATE TABLE "RewardTransaction" (
    "id" UUID NOT NULL,
    "walletId" UUID NOT NULL,
    "collectionId" UUID,
    "redemptionId" UUID,
    "kind" "RewardKind" NOT NULL,
    "points" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RewardTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MonthlyTarget" (
    "month" DATE NOT NULL,
    "targetKg" DECIMAL(10,3) NOT NULL,

    CONSTRAINT "MonthlyTarget_pkey" PRIMARY KEY ("month")
);

-- CreateTable
CREATE TABLE "MonthlyProgress" (
    "householdId" UUID NOT NULL,
    "month" DATE NOT NULL,
    "collectedKg" DECIMAL(10,3) NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MonthlyProgress_pkey" PRIMARY KEY ("householdId","month")
);

-- CreateTable
CREATE TABLE "CollectionStreak" (
    "householdId" UUID NOT NULL,
    "currentCount" INTEGER NOT NULL DEFAULT 0,
    "longestCount" INTEGER NOT NULL DEFAULT 0,
    "lastCollectedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CollectionStreak_pkey" PRIMARY KEY ("householdId")
);

-- CreateTable
CREATE TABLE "Achievement" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,

    CONSTRAINT "Achievement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HouseholdAchievement" (
    "householdId" UUID NOT NULL,
    "achievementId" UUID NOT NULL,
    "awardedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HouseholdAchievement_pkey" PRIMARY KEY ("householdId","achievementId")
);

-- CreateTable
CREATE TABLE "MissedAppointment" (
    "pickupId" UUID NOT NULL,
    "reason" TEXT,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MissedAppointment_pkey" PRIMARY KEY ("pickupId")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Feedback" (
    "id" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "kind" "FeedbackKind" NOT NULL,
    "message" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "Feedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RewardProduct" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "pointsCost" INTEGER NOT NULL,
    "stock" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RewardProduct_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RedemptionRequest" (
    "id" UUID NOT NULL,
    "walletId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "pointsCost" INTEGER NOT NULL,
    "status" "RedemptionStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RedemptionRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" UUID NOT NULL,
    "actorId" UUID,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "ServiceArea_name_key" ON "ServiceArea"("name");

-- CreateIndex
CREATE UNIQUE INDEX "HouseholdProfile_qrIdentifier_key" ON "HouseholdProfile"("qrIdentifier");

-- CreateIndex
CREATE INDEX "HouseholdAddress_householdId_idx" ON "HouseholdAddress"("householdId");

-- CreateIndex
CREATE INDEX "HouseholdAddress_areaId_idx" ON "HouseholdAddress"("areaId");

-- CreateIndex
CREATE INDEX "CollectorProfile_serviceAreaId_idx" ON "CollectorProfile"("serviceAreaId");

-- CreateIndex
CREATE UNIQUE INDEX "WasteCategory_kind_key" ON "WasteCategory"("kind");

-- CreateIndex
CREATE UNIQUE INDEX "WastePointRate_categoryId_effectiveAt_key" ON "WastePointRate"("categoryId", "effectiveAt");

-- CreateIndex
CREATE UNIQUE INDEX "WastePointRate_id_categoryId_key" ON "WastePointRate"("id", "categoryId");

-- CreateIndex
CREATE INDEX "PickupBooking_addressId_scheduledAt_idx" ON "PickupBooking"("addressId", "scheduledAt");

-- CreateIndex
CREATE INDEX "PickupBooking_status_scheduledAt_idx" ON "PickupBooking"("status", "scheduledAt");

-- CreateIndex
CREATE INDEX "CollectorAssignment_collectorId_assignedAt_idx" ON "CollectorAssignment"("collectorId", "assignedAt");

-- CreateIndex
CREATE INDEX "PickupStatusHistory_pickupId_createdAt_idx" ON "PickupStatusHistory"("pickupId", "createdAt");

-- CreateIndex
CREATE INDEX "PickupStatusHistory_actorId_idx" ON "PickupStatusHistory"("actorId");

-- CreateIndex
CREATE UNIQUE INDEX "CollectionRecord_pickupId_key" ON "CollectionRecord"("pickupId");

-- CreateIndex
CREATE INDEX "CollectionWeight_categoryId_idx" ON "CollectionWeight"("categoryId");

-- CreateIndex
CREATE INDEX "CollectionWeight_rateId_categoryId_idx" ON "CollectionWeight"("rateId", "categoryId");

-- CreateIndex
CREATE UNIQUE INDEX "RewardTransaction_collectionId_key" ON "RewardTransaction"("collectionId");

-- CreateIndex
CREATE INDEX "RewardTransaction_walletId_createdAt_idx" ON "RewardTransaction"("walletId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "RewardTransaction_redemptionId_kind_key" ON "RewardTransaction"("redemptionId", "kind");

-- CreateIndex
CREATE INDEX "MonthlyProgress_month_idx" ON "MonthlyProgress"("month");

-- CreateIndex
CREATE UNIQUE INDEX "Achievement_code_key" ON "Achievement"("code");

-- CreateIndex
CREATE INDEX "HouseholdAchievement_achievementId_idx" ON "HouseholdAchievement"("achievementId");

-- CreateIndex
CREATE INDEX "Notification_userId_readAt_createdAt_idx" ON "Notification"("userId", "readAt", "createdAt");

-- CreateIndex
CREATE INDEX "Feedback_authorId_createdAt_idx" ON "Feedback"("authorId", "createdAt");

-- CreateIndex
CREATE INDEX "Feedback_kind_resolvedAt_idx" ON "Feedback"("kind", "resolvedAt");

-- CreateIndex
CREATE INDEX "RedemptionRequest_walletId_createdAt_idx" ON "RedemptionRequest"("walletId", "createdAt");

-- CreateIndex
CREATE INDEX "RedemptionRequest_productId_idx" ON "RedemptionRequest"("productId");

-- CreateIndex
CREATE INDEX "RedemptionRequest_status_createdAt_idx" ON "RedemptionRequest"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "RedemptionRequest_id_walletId_key" ON "RedemptionRequest"("id", "walletId");

-- CreateIndex
CREATE INDEX "AuditLog_actorId_createdAt_idx" ON "AuditLog"("actorId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");

-- AddForeignKey
ALTER TABLE "HouseholdProfile" ADD CONSTRAINT "HouseholdProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HouseholdAddress" ADD CONSTRAINT "HouseholdAddress_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "HouseholdProfile"("userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HouseholdAddress" ADD CONSTRAINT "HouseholdAddress_areaId_fkey" FOREIGN KEY ("areaId") REFERENCES "ServiceArea"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollectorProfile" ADD CONSTRAINT "CollectorProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollectorProfile" ADD CONSTRAINT "CollectorProfile_serviceAreaId_fkey" FOREIGN KEY ("serviceAreaId") REFERENCES "ServiceArea"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WastePointRate" ADD CONSTRAINT "WastePointRate_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "WasteCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PickupBooking" ADD CONSTRAINT "PickupBooking_addressId_fkey" FOREIGN KEY ("addressId") REFERENCES "HouseholdAddress"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollectorAssignment" ADD CONSTRAINT "CollectorAssignment_pickupId_fkey" FOREIGN KEY ("pickupId") REFERENCES "PickupBooking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollectorAssignment" ADD CONSTRAINT "CollectorAssignment_collectorId_fkey" FOREIGN KEY ("collectorId") REFERENCES "CollectorProfile"("userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PickupStatusHistory" ADD CONSTRAINT "PickupStatusHistory_pickupId_fkey" FOREIGN KEY ("pickupId") REFERENCES "PickupBooking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PickupStatusHistory" ADD CONSTRAINT "PickupStatusHistory_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollectionRecord" ADD CONSTRAINT "CollectionRecord_pickupId_fkey" FOREIGN KEY ("pickupId") REFERENCES "CollectorAssignment"("pickupId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollectionWeight" ADD CONSTRAINT "CollectionWeight_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "CollectionRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollectionWeight" ADD CONSTRAINT "CollectionWeight_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "WasteCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollectionWeight" ADD CONSTRAINT "CollectionWeight_rateId_categoryId_fkey" FOREIGN KEY ("rateId", "categoryId") REFERENCES "WastePointRate"("id", "categoryId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RewardWallet" ADD CONSTRAINT "RewardWallet_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "HouseholdProfile"("userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RewardTransaction" ADD CONSTRAINT "RewardTransaction_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "RewardWallet"("householdId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RewardTransaction" ADD CONSTRAINT "RewardTransaction_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "CollectionRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RewardTransaction" ADD CONSTRAINT "RewardTransaction_redemptionId_walletId_fkey" FOREIGN KEY ("redemptionId", "walletId") REFERENCES "RedemptionRequest"("id", "walletId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MonthlyProgress" ADD CONSTRAINT "MonthlyProgress_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "HouseholdProfile"("userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MonthlyProgress" ADD CONSTRAINT "MonthlyProgress_month_fkey" FOREIGN KEY ("month") REFERENCES "MonthlyTarget"("month") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollectionStreak" ADD CONSTRAINT "CollectionStreak_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "HouseholdProfile"("userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HouseholdAchievement" ADD CONSTRAINT "HouseholdAchievement_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "HouseholdProfile"("userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HouseholdAchievement" ADD CONSTRAINT "HouseholdAchievement_achievementId_fkey" FOREIGN KEY ("achievementId") REFERENCES "Achievement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MissedAppointment" ADD CONSTRAINT "MissedAppointment_pickupId_fkey" FOREIGN KEY ("pickupId") REFERENCES "PickupBooking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RedemptionRequest" ADD CONSTRAINT "RedemptionRequest_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "RewardWallet"("householdId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RedemptionRequest" ADD CONSTRAINT "RedemptionRequest_productId_fkey" FOREIGN KEY ("productId") REFERENCES "RewardProduct"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "WastePointRate" ADD CONSTRAINT "WastePointRate_nonnegative" CHECK ("pointsPerKg" >= 0);
ALTER TABLE "CollectionWeight" ADD CONSTRAINT "CollectionWeight_nonnegative" CHECK ("kilograms" >= 0);
ALTER TABLE "RewardWallet" ADD CONSTRAINT "RewardWallet_nonnegative" CHECK ("balance" >= 0);
ALTER TABLE "RewardTransaction" ADD CONSTRAINT "RewardTransaction_source_and_direction" CHECK (
  ("kind" = 'COLLECTION_CREDIT' AND "collectionId" IS NOT NULL AND "redemptionId" IS NULL AND "points" > 0) OR
  ("kind" = 'REDEMPTION_DEBIT' AND "collectionId" IS NULL AND "redemptionId" IS NOT NULL AND "points" < 0) OR
  ("kind" = 'REFUND' AND "collectionId" IS NULL AND "redemptionId" IS NOT NULL AND "points" > 0)
);
ALTER TABLE "MonthlyTarget" ADD CONSTRAINT "MonthlyTarget_valid" CHECK (EXTRACT(DAY FROM "month") = 1 AND "targetKg" > 0);
ALTER TABLE "MonthlyProgress" ADD CONSTRAINT "MonthlyProgress_nonnegative" CHECK ("collectedKg" >= 0);
ALTER TABLE "CollectionStreak" ADD CONSTRAINT "CollectionStreak_valid" CHECK ("currentCount" >= 0 AND "longestCount" >= "currentCount");
ALTER TABLE "RewardProduct" ADD CONSTRAINT "RewardProduct_valid" CHECK ("pointsCost" > 0 AND "stock" >= 0);
ALTER TABLE "RedemptionRequest" ADD CONSTRAINT "RedemptionRequest_positive_cost" CHECK ("pointsCost" > 0);

-- Application tables are accessible through the Express API.
ALTER TABLE public."User" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."ServiceArea" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."HouseholdProfile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."HouseholdAddress" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."CollectorProfile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."WasteCategory" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."WastePointRate" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."PickupBooking" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."CollectorAssignment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."PickupStatusHistory" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."CollectionRecord" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."CollectionWeight" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."RewardWallet" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."RewardTransaction" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."MonthlyTarget" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."MonthlyProgress" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."CollectionStreak" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Achievement" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."HouseholdAchievement" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."MissedAppointment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Notification" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Feedback" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."RewardProduct" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."RedemptionRequest" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."AuditLog" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."User", public."ServiceArea", public."HouseholdProfile", public."HouseholdAddress", public."CollectorProfile", public."WasteCategory", public."WastePointRate", public."PickupBooking", public."CollectorAssignment", public."PickupStatusHistory", public."CollectionRecord", public."CollectionWeight", public."RewardWallet", public."RewardTransaction", public."MonthlyTarget", public."MonthlyProgress", public."CollectionStreak", public."Achievement", public."HouseholdAchievement", public."MissedAppointment", public."Notification", public."Feedback", public."RewardProduct", public."RedemptionRequest", public."AuditLog" FROM PUBLIC, anon, authenticated;

COMMIT;
