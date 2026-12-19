import { NextRequest } from "next/server";
import type { JWSTransactionDecodedPayload } from "@apple/app-store-server-library";
import { prisma } from "@/lib/prisma";
import { alertOnFailure } from "@/lib/alert";
import { ApiError, badRequest, handleApiRequest, readJsonObject, requireAuth } from "@/lib/api-auth";
import { toSubscriptionResponse } from "@/lib/api-subscription";
import { AppleVerificationError, verifyTransaction } from "@/lib/apple";
import { appleSyncEvent, mapAppleTransaction } from "@/lib/apple-subscription";
import { applyAppleUpdate, type AppleBillingRow } from "@/lib/services/apple-billing";

const NOT_YOURS = "This App Store subscription belongs to another Odometry account.";

function serverError() {
  return new ApiError("An unexpected error occurred", 500, "INTERNAL_ERROR");
}

async function verify(signedTransaction: string) {
  try {
    return await verifyTransaction(signedTransaction);
  } catch (err) {
    if (err instanceof AppleVerificationError && !err.retryable) {
      throw new ApiError("Invalid App Store transaction", 400, "INVALID_TRANSACTION");
    }
    await alertOnFailure("Apple transaction verification failed", err);
    if (err instanceof AppleVerificationError) {
      throw new ApiError("Could not reach the App Store. Try again.", 502, "UPSTREAM_ERROR");
    }
    throw serverError();
  }
}

// Ownership comes only from the verified transaction, never from anything else the client sends.
function belongsTo(
  row: AppleBillingRow & { appAccountToken: string; appleOriginalTransactionId: string | null },
  tx: JWSTransactionDecodedPayload,
) {
  return (
    tx.appAccountToken === row.appAccountToken ||
    (!!tx.originalTransactionId && tx.originalTransactionId === row.appleOriginalTransactionId)
  );
}

function isUniqueViolation(err: unknown) {
  return (err as { code?: unknown } | null)?.code === "P2002";
}

/** Syncs a StoreKit transaction pushed by the iOS app after a purchase or restore. */
export async function POST(req: NextRequest) {
  return handleApiRequest(async () => {
    const userId = await requireAuth(req);
    const { signedTransaction } = await readJsonObject(req);
    if (typeof signedTransaction !== "string" || signedTransaction.length === 0) {
      throw badRequest("signedTransaction is required");
    }

    const { transaction, environment } = await verify(signedTransaction);

    const productId = process.env.APPLE_PRODUCT_ID;
    if (!productId) {
      await alertOnFailure("Apple transaction sync", new Error("Missing env vars: APPLE_PRODUCT_ID"));
      throw serverError();
    }

    const update = mapAppleTransaction({ transaction, productId, now: new Date() });
    if (!update) {
      throw new ApiError("This purchase is not the Odometry Pro plan.", 422, "UNPROCESSABLE");
    }

    const row = await prisma.subscription.findUnique({ where: { userId } });
    if (!row) throw new ApiError("Subscription not found", 404, "NOT_FOUND");
    if (!belongsTo(row, transaction)) throw new ApiError(NOT_YOURS, 409, "CONFLICT");

    const signedAt = new Date(transaction.signedDate ?? Date.now());
    const event = appleSyncEvent({ transaction, environment, signedAt });

    try {
      await applyAppleUpdate(row, update, { environment, signedAt, event });
    } catch (err) {
      if (isUniqueViolation(err)) {
        await alertOnFailure("Apple transaction already linked to another account", err);
        throw new ApiError(NOT_YOURS, 409, "CONFLICT");
      }
      await alertOnFailure("Apple transaction sync failed", err);
      throw serverError();
    }

    const current = await prisma.subscription.findUnique({ where: { userId } });
    if (!current) throw new ApiError("Subscription not found", 404, "NOT_FOUND");
    return toSubscriptionResponse(current);
  });
}
