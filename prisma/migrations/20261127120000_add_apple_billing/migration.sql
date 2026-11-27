-- CreateEnum
CREATE TYPE "BillingProvider" AS ENUM ('STRIPE', 'APPLE');

-- AlterTable
-- gen_random_uuid() is volatile, so Postgres evaluates it per existing row: every row gets its own token.
ALTER TABLE "Subscription" ADD COLUMN     "appAccountToken" UUID NOT NULL DEFAULT gen_random_uuid(),
ADD COLUMN     "appleEnvironment" TEXT,
ADD COLUMN     "appleLastEventAt" TIMESTAMP(3),
ADD COLUMN     "appleOriginalTransactionId" TEXT,
ADD COLUMN     "provider" "BillingProvider";

-- CreateIndex
CREATE UNIQUE INDEX "Subscription_appAccountToken_key" ON "Subscription"("appAccountToken");

-- CreateIndex
CREATE UNIQUE INDEX "Subscription_appleOriginalTransactionId_key" ON "Subscription"("appleOriginalTransactionId");

-- Backfill: rows that already have a Stripe subscription are Stripe-owned.
UPDATE "Subscription" SET "provider" = 'STRIPE' WHERE "stripeSubscriptionId" IS NOT NULL;
