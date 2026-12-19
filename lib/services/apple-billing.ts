import type { Prisma } from "@/generated/prisma/client";
import { alertOnFailure } from "@/lib/alert";
import type { AppleEnvironment } from "@/lib/apple";
import type { AppleStatusUpdate } from "@/lib/apple-subscription";
import { saveSubscriptionEvent } from "@/lib/services/subscription-history";
import type { ProviderEvent } from "@/lib/subscription-history";

const LIVE_STRIPE_STATUSES = new Set(["active", "trialing", "past_due"]);

/** The Subscription fields the Apple write path reads. */
export interface AppleBillingRow {
  id: string;
  provider: "STRIPE" | "APPLE" | null;
  status: string;
  stripeSubscriptionId: string | null;
  appleLastEventAt: Date | null;
}

interface ApplyContext {
  environment: AppleEnvironment;
  /** Apple's signedDate for the event, used to drop out-of-order updates. */
  signedAt: Date;
  /** Saved to the subscription history, even when the update is skipped. */
  event: ProviderEvent;
}

function shouldApply(row: AppleBillingRow, update: AppleStatusUpdate, signedAt: Date) {
  if (row.provider !== "APPLE" && !update.takesOwnership) return false;
  return !row.appleLastEventAt || signedAt >= row.appleLastEventAt;
}

function hasLiveStripe(row: AppleBillingRow) {
  return (
    row.provider === "STRIPE" &&
    !!row.stripeSubscriptionId &&
    LIVE_STRIPE_STATUSES.has(row.status)
  );
}

/**
 * Writes an Apple status update with the ownership and ordering rules shared by the
 * notification webhook and the iOS transaction sync, and records the event. Throws on a DB error.
 */
export async function applyAppleUpdate(
  row: AppleBillingRow,
  update: AppleStatusUpdate,
  { environment, signedAt, event }: ApplyContext,
): Promise<{ applied: boolean }> {
  if (!shouldApply(row, update, signedAt)) {
    return saveSubscriptionEvent({ subscriptionId: row.id, event, update: null });
  }

  const write = (db: Prisma.TransactionClient) =>
    db.subscription.updateMany({
      // Re-checked in the write so a concurrent newer event or a Stripe takeover wins.
      where: {
        id: row.id,
        OR: [{ appleLastEventAt: null }, { appleLastEventAt: { lte: signedAt } }],
        ...(update.takesOwnership ? {} : { provider: "APPLE" as const }),
      },
      data: {
        status: update.status,
        currentPeriodEnd: update.currentPeriodEnd,
        appleOriginalTransactionId: update.originalTransactionId,
        appleEnvironment: environment,
        appleLastEventAt: signedAt,
        ...(update.takesOwnership ? { provider: "APPLE" as const } : {}),
      },
    });
  const { applied } = await saveSubscriptionEvent({ subscriptionId: row.id, event, update: write });

  if (update.takesOwnership && hasLiveStripe(row)) {
    await alertOnFailure(
      "Apple subscription took over a live Stripe subscription; cancel it in Stripe",
      new Error(`subscription ${row.id}, stripe ${row.stripeSubscriptionId}`),
    );
  }

  return { applied };
}
