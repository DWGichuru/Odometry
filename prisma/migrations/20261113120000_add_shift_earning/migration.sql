-- CreateTable
CREATE TABLE "ShiftEarning" (
    "id" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "amountEarned" DOUBLE PRECISION NOT NULL,
    "tripsCompleted" INTEGER NOT NULL,

    CONSTRAINT "ShiftEarning_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ShiftEarning_shiftId_platform_key" ON "ShiftEarning"("shiftId", "platform");

-- AddForeignKey
ALTER TABLE "ShiftEarning" ADD CONSTRAINT "ShiftEarning_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "Shift"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: every existing shift becomes one earnings line with its old values.
INSERT INTO "ShiftEarning" ("id", "shiftId", "platform", "amountEarned", "tripsCompleted")
SELECT gen_random_uuid()::text, "id", "platform", "amountEarned", "tripsCompleted"
FROM "Shift";

-- AlterTable
ALTER TABLE "Shift" DROP COLUMN "platform",
ALTER COLUMN "amountEarned" SET DEFAULT 0,
ALTER COLUMN "tripsCompleted" SET DEFAULT 0;
