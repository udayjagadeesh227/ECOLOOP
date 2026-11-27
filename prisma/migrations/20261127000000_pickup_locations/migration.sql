BEGIN;
-- CreateTable
CREATE TABLE "AddressPoint" (
    "addressId" UUID NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "AddressPoint_pkey" PRIMARY KEY ("addressId")
);

-- CreateTable
CREATE TABLE "CollectorPosition" (
    "collectorId" UUID NOT NULL,
    "pickupId" UUID NOT NULL,
    "sessionId" UUID,
    "assignmentTime" TIMESTAMP(3) NOT NULL,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "accuracy" DOUBLE PRECISION,
    "measuredAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CollectorPosition_pkey" PRIMARY KEY ("collectorId")
);

-- AddForeignKey
ALTER TABLE "AddressPoint" ADD CONSTRAINT "AddressPoint_addressId_fkey" FOREIGN KEY ("addressId") REFERENCES "HouseholdAddress"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollectorPosition" ADD CONSTRAINT "CollectorPosition_collectorId_fkey" FOREIGN KEY ("collectorId") REFERENCES "CollectorProfile"("userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollectorPosition" ADD CONSTRAINT "CollectorPosition_pickupId_fkey" FOREIGN KEY ("pickupId") REFERENCES "PickupBooking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AddressPoint" ADD CHECK(latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180);
ALTER TABLE "CollectorPosition" ADD CHECK(latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180 AND accuracy BETWEEN 0 AND 100000);
ALTER TABLE "AddressPoint" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CollectorPosition" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "AddressPoint","CollectorPosition" FROM PUBLIC, anon, authenticated;
COMMIT;
