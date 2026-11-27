export type AppleSubStatus = "trialing" | "active" | "past_due" | "canceled";

/** The subset of Apple's decoded JWSTransactionDecodedPayload the mapping reads. */
export interface AppleTransactionInfo {
  originalTransactionId?: string;
  productId?: string;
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
