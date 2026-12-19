import { type NextRequest, NextResponse } from "next/server";
import type { JWSTransactionDecodedPayload } from "@apple/app-store-server-library";
import { prisma } from "@/lib/prisma";
import { alertOnFailure } from "@/lib/alert";
import {
  AppleConfigError,
  AppleVerificationError,
  verifyNotification,
} from "@/lib/apple";
import { appleNotificationEvent, mapAppleNotification } from "@/lib/apple-subscription";
import { applyAppleUpdate } from "@/lib/services/apple-billing";
import { countRejectedWebhook } from "@/lib/services/metrics";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function ok() {
  return NextResponse.json({ received: true });
}

function badRequest(error: string) {
  return NextResponse.json({ error }, { status: 400 });
}

function serverError() {
  return NextResponse.json({ error: "Notification processing failed" }, { status: 500 });
}

async function readSignedPayload(request: NextRequest): Promise<string | null> {
  try {
    const body: unknown = await request.json();
    const payload = (body as { signedPayload?: unknown } | null)?.signedPayload;
    return typeof payload === "string" && payload.length > 0 ? payload : null;
  } catch {
    return null;
  }
}

async function findSubscription(tx: JWSTransactionDecodedPayload) {
  if (tx.originalTransactionId) {
    const linked = await prisma.subscription.findUnique({
      where: { appleOriginalTransactionId: tx.originalTransactionId },
    });
    if (linked) return linked;
  }
  // A malformed token would make Postgres reject the uuid cast, so check it first.
  if (tx.appAccountToken && UUID.test(tx.appAccountToken)) {
    return prisma.subscription.findUnique({ where: { appAccountToken: tx.appAccountToken } });
  }
  return null;
}

function isUniqueViolation(err: unknown) {
  return (err as { code?: unknown } | null)?.code === "P2002";
}

async function verify(signedPayload: string) {
  try {
    return { verified: await verifyNotification(signedPayload) };
  } catch (err) {
    if (err instanceof AppleVerificationError && !err.retryable) {
      await countRejectedWebhook("APPLE");
      return { response: badRequest("Invalid signature") };
    }
    await alertOnFailure("Apple notification verification failed", err);
    return { response: serverError() };
  }
}

export async function POST(request: NextRequest) {
  const signedPayload = await readSignedPayload(request);
  if (!signedPayload) return badRequest("Missing signedPayload");

  const { verified, response } = await verify(signedPayload);
  if (!verified) return response;

  const { notification, transaction } = verified;
  if (notification.notificationType === "TEST") return ok();

  const productId = process.env.APPLE_PRODUCT_ID;
  if (!productId) {
    await alertOnFailure("Apple notification", new AppleConfigError("Missing env vars: APPLE_PRODUCT_ID"));
    return serverError();
  }

  const notificationType = String(notification.notificationType);
  const subtype = notification.subtype ? String(notification.subtype) : undefined;
  const update = mapAppleNotification({ notificationType, subtype, transaction, productId });
  if (!update || !transaction) return ok();

  const { environment } = verified;
  const signedAt = new Date(notification.signedDate ?? Date.now());
  const event = appleNotificationEvent({
    notificationType,
    subtype,
    notificationUUID: notification.notificationUUID,
    transaction,
    environment,
    signedAt,
  });

  try {
    const row = await findSubscription(transaction);
    if (!row) {
      await alertOnFailure(
        "Apple notification for unknown user",
        new Error(`${notification.notificationType} for originalTransactionId ${transaction.originalTransactionId}`),
      );
      return ok();
    }
    await applyAppleUpdate(row, update, { environment, signedAt, event });
  } catch (err) {
    // The transaction is already linked to another account: retrying cannot fix it.
    if (isUniqueViolation(err)) {
      await alertOnFailure("Apple transaction already linked to another account", err);
      return ok();
    }
    await alertOnFailure("Apple notification processing failed", err);
    return serverError();
  }

  return ok();
}
