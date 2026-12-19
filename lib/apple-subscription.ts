import { appleAmount, type EndReason, type ProviderEvent } from "@/lib/subscription-history";

export type AppleSubStatus = "trialing" | "active" | "past_due" | "canceled";

/** The subset of Apple's decoded JWSTransactionDecodedPayload the mapping reads. */
export interface AppleTransactionInfo {
  originalTransactionId?: string;
  transactionId?: string;
  productId?: string;
  /** Thousandths of a currency unit. */
  price?: number;
  currency?: string;
  /** Milliseconds since the epoch, as Apple sends it. */
  expiresDate?: number;
  /** 1 = introductory offer. */
  offerType?: number;
  offerDiscountType?: string;
  /** Milliseconds since the epoch; set when Apple refunded or revoked the purchase. */
  revocationDate?: number;
  appAccountToken?: string;
}

export interface AppleNotificationInput {
  notificationType: string;
  subtype?: string;
  transaction?: AppleTransactionInfo;
  /** The Pro product ID; transactions for any other product are ignored. */
  productId: string;
}

export interface AppleStatusUpdate {
  /** Undefined leaves the stored status unchanged. */
  status?: AppleSubStatus;
  currentPeriodEnd?: Date;
  originalTransactionId?: string;
  /** A subscribe event moves the row to Apple even if Stripe owned it. */
  takesOwnership: boolean;
}

const ACTIVE_TYPES = new Set(["DID_RENEW", "OFFER_REDEEMED", "REFUND_REVERSED"]);
const PERIOD_ONLY_TYPES = new Set([
  "DID_CHANGE_RENEWAL_STATUS",
  "DID_CHANGE_RENEWAL_PREF",
  "RENEWAL_EXTENDED",
]);
const PAST_DUE_TYPES = new Set(["DID_FAIL_TO_RENEW", "GRACE_PERIOD_EXPIRED"]);
const CANCELED_TYPES = new Set(["EXPIRED", "REFUND", "REVOKE"]);

function isIntroFreeTrial(tx: AppleTransactionInfo): boolean {
  return tx.offerType === 1 && tx.offerDiscountType === "FREE_TRIAL";
}

function statusFor(
  type: string,
  tx: AppleTransactionInfo,
): AppleSubStatus | undefined | null {
  if (type === "SUBSCRIBED") return isIntroFreeTrial(tx) ? "trialing" : "active";
  if (ACTIVE_TYPES.has(type)) return "active";
  if (PERIOD_ONLY_TYPES.has(type)) return undefined;
  if (PAST_DUE_TYPES.has(type)) return "past_due";
  if (CANCELED_TYPES.has(type)) return "canceled";
  return null;
}

/** Maps a verified App Store Server Notification to a Subscription update, or null for a no-op. */
export function mapAppleNotification(
  input: AppleNotificationInput,
): AppleStatusUpdate | null {
  const tx = input.transaction;
  if (!tx || tx.productId !== input.productId) return null;

  const status = statusFor(input.notificationType, tx);
  if (status === null) return null;

  return {
    status,
    currentPeriodEnd:
      tx.expiresDate !== undefined ? new Date(tx.expiresDate) : undefined,
    originalTransactionId: tx.originalTransactionId,
    takesOwnership: input.notificationType === "SUBSCRIBED",
  };
}

export interface AppleTransactionInput {
  transaction: AppleTransactionInfo;
  /** The Pro product ID; transactions for any other product are ignored. */
  productId: string;
  now: Date;
}

/**
 * Maps a client-pushed transaction to a Subscription update, or null for another product.
 * Only a live transaction takes ownership, so a stale or expired push can never pull a
 * Stripe-backed row over to Apple.
 */
export function mapAppleTransaction(
  input: AppleTransactionInput,
): AppleStatusUpdate | null {
  const tx = input.transaction;
  if (tx.productId !== input.productId) return null;

  const live =
    tx.revocationDate === undefined &&
    tx.expiresDate !== undefined &&
    tx.expiresDate > input.now.getTime();

  return {
    status: live ? "active" : "canceled",
    currentPeriodEnd:
      tx.expiresDate !== undefined ? new Date(tx.expiresDate) : undefined,
    originalTransactionId: tx.originalTransactionId,
    takesOwnership: live,
  };
}

const RENEWAL_KINDS: Record<string, ProviderEvent["kind"]> = {
  AUTO_RENEW_DISABLED: "RENEWAL_OFF",
  AUTO_RENEW_ENABLED: "RENEWAL_ON",
};

const EVENT_KINDS: Record<string, ProviderEvent["kind"]> = {
  SUBSCRIBED: "PURCHASED",
  DID_RENEW: "PAID",
  DID_FAIL_TO_RENEW: "PAYMENT_FAILED",
  EXPIRED: "CANCELED",
  REVOKE: "CANCELED",
  REFUND: "REFUNDED",
};

const PAYMENT_TYPES = new Set(["SUBSCRIBED", "DID_RENEW"]);

const EXPIRY_REASONS: Record<string, EndReason> = {
  VOLUNTARY: "driver_canceled",
  BILLING_RETRY: "payment_failed",
};

interface AppleEventContext {
  transaction: AppleTransactionInfo;
  environment: string;
  signedAt: Date;
}

export interface AppleNotificationEventInput extends AppleEventContext {
  notificationType: string;
  subtype?: string;
  notificationUUID?: string;
}

function notificationKind(type: string, subtype = ""): ProviderEvent["kind"] {
  if (type === "DID_CHANGE_RENEWAL_STATUS") return RENEWAL_KINDS[subtype] ?? "OTHER";
  return EVENT_KINDS[type] ?? "OTHER";
}

function endReason(type: string, subtype = ""): EndReason {
  if (type === "REFUND") return "refunded";
  return (type === "EXPIRED" && EXPIRY_REASONS[subtype]) || "other";
}

function paymentFrom(type: string, tx: AppleTransactionInfo): ProviderEvent["payment"] {
  if (!PAYMENT_TYPES.has(type) || tx.price === undefined || !tx.currency) return undefined;
  return { amount: appleAmount(tx.price), currency: tx.currency };
}

/** Describes a verified notification for the subscription history. */
export function appleNotificationEvent(input: AppleNotificationEventInput): ProviderEvent {
  const { notificationType: type, subtype, transaction, signedAt } = input;
  const transactionId = transaction.transactionId ?? transaction.originalTransactionId;
  return {
    source: "APPLE_NOTIFICATION",
    sourceEventId: input.notificationUUID ?? `${type}:${transactionId}:${signedAt.getTime()}`,
    sourceType: subtype ? `${type}:${subtype}` : type,
    kind: notificationKind(type, subtype),
    provider: "APPLE",
    occurredAt: signedAt,
    endReason: endReason(type, subtype),
    payment: paymentFrom(type, transaction),
    environment: input.environment,
  };
}

/** Never carries a payment: Apple's notification reports the same one. */
export function appleSyncEvent(input: AppleEventContext): ProviderEvent {
  const { transaction, environment, signedAt } = input;
  const transactionId = transaction.transactionId ?? transaction.originalTransactionId;
  return {
    source: "APPLE_SYNC",
    sourceEventId: `sync:${transactionId}:${signedAt.getTime()}`,
    sourceType: "TRANSACTION_SYNC",
    kind: "OTHER",
    provider: "APPLE",
    occurredAt: signedAt,
    environment,
  };
}
