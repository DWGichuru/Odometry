import type { Prisma } from "@/generated/prisma/client";
import { isInternalEmail, parseAdminEmails } from "@/lib/admin";
import { alertOnFailure } from "@/lib/alert";
import type { CounterPoint } from "@/lib/metrics";
import { prisma } from "@/lib/prisma";
import { addToCounter } from "@/lib/services/metrics";
import {
  changeCounts,
  isSubscribed,
  subscriptionChange,
  type ProviderEvent,
  type SubscriptionSnapshot,
} from "@/lib/subscription-history";

type Db = Prisma.TransactionClient;

export interface SubscriptionEventWrite {
  subscriptionId: string;
  event: ProviderEvent;
  /**
   * The billing update, or null to only record the event. It can run twice, so it must be
   * safe to repeat, and it must use the client it is given.
   */
  update: ((db: Db) => Promise<{ count: number }>) | null;
}

interface LockedSubscription extends SubscriptionSnapshot {
  isLifetimeFree: boolean;
  appleEnvironment: string | null;
  email: string;
}

/** Holds the row until the transaction ends, so two events can't both claim one change. */
async function lockSubscription(
  db: Db,
  subscriptionId: string,
): Promise<LockedSubscription | null> {
  const [row] = await db.$queryRaw<LockedSubscription[]>`
    SELECT s."provider", s."status", s."isLifetimeFree", s."appleEnvironment", u."email"
    FROM "Subscription" s JOIN "User" u ON u."id" = s."userId"
    WHERE s."id" = ${subscriptionId}
    FOR UPDATE OF s`;
  return row ?? null;
}

async function applyAndRecord(db: Db, { subscriptionId, event, update }: SubscriptionEventWrite) {
  const before = await lockSubscription(db, subscriptionId);
  if (!before) return { applied: false };

  const applied = update !== null && (await update(db)).count > 0;
  const after = applied
    ? await db.subscription.findUniqueOrThrow({
        where: { id: subscriptionId },
        select: { provider: true, status: true },
      })
    : before;
  const change = subscriptionChange(before, after);
  if (event.kind === "OTHER" && !change && before.status === after.status) return { applied };

  const endReason = change === "ENDED" ? (event.endReason ?? "other") : null;
  const environment = event.environment ?? null;
  const { count: inserted } = await db.subscriptionEvent.createMany({
    data: [
      {
        subscriptionId,
        source: event.source,
        sourceEventId: event.sourceEventId,
        sourceType: event.sourceType,
        kind: event.kind,
        provider: event.provider,
        applied,
        fromStatus: before.status,
        toStatus: after.status,
        change,
        endReason,
        amount: event.payment?.amount,
        currency: event.payment?.currency.toUpperCase(),
        environment,
        occurredAt: event.occurredAt,
      },
    ],
    skipDuplicates: true,
  });
  if (inserted === 0) return { applied };

  const counts = changeCounts(
    {
      change,
      provider: event.provider,
      endReason,
      environment,
      isLifetimeFree: before.isLifetimeFree,
      isInternal: isInternalEmail(before.email, parseAdminEmails(process.env.ADMIN_EMAILS)),
    },
    new Date(),
  );
  for (const point of counts) await addToCounter(point, db);
  return { applied };
}

/**
 * Counts a subscription that ends because its account is being deleted. Deleting the Stripe
 * customer also sends a cancellation webhook; whichever locks the row first counts the end.
 * Call it before any other write, so it takes locks in the same order as the webhook.
 */
export async function lockAndCountDeletion(db: Db, subscriptionId: string): Promise<CounterPoint[]> {
  const row = await lockSubscription(db, subscriptionId);
  if (!row?.provider || !isSubscribed(row)) return [];
  return changeCounts(
    {
      change: "ENDED",
      provider: row.provider,
      endReason: "account_deleted",
      // A driver who later moves to Stripe keeps the old appleEnvironment.
      environment: row.provider === "APPLE" ? row.appleEnvironment : null,
      isLifetimeFree: row.isLifetimeFree,
      isInternal: isInternalEmail(row.email, parseAdminEmails(process.env.ADMIN_EMAILS)),
    },
    new Date(),
  );
}

/** Prisma's messages can quote the query's values, which include provider IDs. */
function withoutDetails(err: unknown): Error {
  const code = (err as { code?: unknown } | null)?.code;
  const name = err instanceof Error ? err.name : "Unknown error";
  return new Error(typeof code === "string" ? `${name} ${code}` : name);
}

/**
 * Applies a billing update and records it together. If that fails, applies the update
 * alone: missing history must not cost a driver access. Throws only if the update fails.
 */
export async function saveSubscriptionEvent(
  write: SubscriptionEventWrite,
): Promise<{ applied: boolean }> {
  try {
    return await prisma.$transaction((tx) => applyAndRecord(tx, write));
  } catch (err) {
    const applied = write.update !== null && (await write.update(prisma)).count > 0;
    await alertOnFailure("Subscription history failed and was skipped", withoutDetails(err));
    return { applied };
  }
}
