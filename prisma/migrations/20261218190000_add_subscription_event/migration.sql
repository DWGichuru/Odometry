-- CreateEnum
CREATE TYPE "SubscriptionEventSource" AS ENUM ('STRIPE_WEBHOOK', 'APPLE_NOTIFICATION', 'APPLE_SYNC', 'BACKFILL');

-- CreateEnum
CREATE TYPE "SubscriptionEventKind" AS ENUM ('PURCHASED', 'PAID', 'PAYMENT_FAILED', 'RENEWAL_OFF', 'RENEWAL_ON', 'CANCELED', 'REFUNDED', 'OTHER');

-- CreateEnum
CREATE TYPE "SubscriptionChange" AS ENUM ('STARTED', 'ENDED', 'PAST_DUE', 'RECOVERED');

-- CreateTable
CREATE TABLE "SubscriptionEvent" (
    "id" TEXT NOT NULL,
    "subscriptionId" TEXT NOT NULL,
    "source" "SubscriptionEventSource" NOT NULL,
    "sourceEventId" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL,
    "kind" "SubscriptionEventKind" NOT NULL,
    "provider" "BillingProvider" NOT NULL,
    "applied" BOOLEAN NOT NULL,
    "fromStatus" "SubscriptionStatus" NOT NULL,
    "toStatus" "SubscriptionStatus" NOT NULL,
    "change" "SubscriptionChange",
    "endReason" TEXT,
    "amount" DECIMAL(18,6),
    "currency" TEXT,
    "environment" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SubscriptionEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionEvent_sourceEventId_key" ON "SubscriptionEvent"("sourceEventId");

-- CreateIndex
CREATE INDEX "SubscriptionEvent_subscriptionId_occurredAt_idx" ON "SubscriptionEvent"("subscriptionId", "occurredAt");

-- CreateIndex
CREATE INDEX "SubscriptionEvent_change_occurredAt_idx" ON "SubscriptionEvent"("change", "occurredAt");

-- AddForeignKey
ALTER TABLE "SubscriptionEvent" ADD CONSTRAINT "SubscriptionEvent_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "Subscription"("id") ON DELETE CASCADE ON UPDATE CASCADE;

