import {
  Environment,
  SignedDataVerifier,
  VerificationException,
  VerificationStatus,
  type JWSRenewalInfoDecodedPayload,
  type JWSTransactionDecodedPayload,
  type ResponseBodyV2DecodedPayload,
} from "@apple/app-store-server-library";
import { APPLE_ROOT_CERTIFICATES } from "@/lib/apple-root-certs";

export type AppleEnvironment = Environment.PRODUCTION | Environment.SANDBOX;

export interface VerifiedNotification {
  notification: ResponseBodyV2DecodedPayload;
  transaction?: JWSTransactionDecodedPayload;
  renewalInfo?: JWSRenewalInfoDecodedPayload;
  environment: AppleEnvironment;
}

export class AppleConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AppleConfigError";
  }
}

/** The payload failed verification. `retryable` means Apple could not be reached to check revocation. */
export class AppleVerificationError extends Error {
  constructor(
    readonly status: VerificationStatus | undefined,
    readonly retryable: boolean,
    options?: { cause?: unknown },
  ) {
    super(`Apple payload verification failed (status ${status ?? "unknown"})`, options);
    this.name = "AppleVerificationError";
  }
}

interface AppleConfig {
  bundleId: string;
  appAppleId: number;
}

function readConfig(): AppleConfig {
  const bundleId = process.env.APPLE_BUNDLE_ID;
  const appId = process.env.APPLE_APP_ID;
  const missing = [
    !bundleId && "APPLE_BUNDLE_ID",
    !appId && "APPLE_APP_ID",
  ].filter(Boolean);
  if (missing.length > 0) {
    throw new AppleConfigError(`Missing env vars: ${missing.join(", ")}`);
  }
  const appAppleId = Number(appId);
  if (!Number.isSafeInteger(appAppleId) || appAppleId <= 0) {
    throw new AppleConfigError("APPLE_APP_ID must be the numeric App Apple ID");
  }
  return { bundleId: bundleId!, appAppleId };
}

function verifierFor(environment: AppleEnvironment, config: AppleConfig) {
  return new SignedDataVerifier(
    APPLE_ROOT_CERTIFICATES,
    true,
    environment,
    config.bundleId,
    config.appAppleId,
  );
}

async function decodeWith(
  environment: AppleEnvironment,
  signedPayload: string,
  config: AppleConfig,
): Promise<VerifiedNotification> {
  const verifier = verifierFor(environment, config);
  const notification = await verifier.verifyAndDecodeNotification(signedPayload);
  const data = notification.data;
  const transaction = data?.signedTransactionInfo
    ? await verifier.verifyAndDecodeTransaction(data.signedTransactionInfo)
    : undefined;
  const renewalInfo = data?.signedRenewalInfo
    ? await verifier.verifyAndDecodeRenewalInfo(data.signedRenewalInfo)
    : undefined;
  return { notification, transaction, renewalInfo, environment };
}

function statusOf(err: unknown): VerificationStatus | undefined {
  return err instanceof VerificationException ? err.status : undefined;
}

function toVerificationError(err: unknown): AppleVerificationError {
  const status = statusOf(err);
  return new AppleVerificationError(
    status,
    status === VerificationStatus.RETRYABLE_VERIFICATION_FAILURE,
    { cause: err },
  );
}

// Both statuses are raised only after the signature chain verifies. A Sandbox payload
// fails Production on the app ID first, because Sandbox notifications carry no appAppleId.
const WRONG_ENVIRONMENT = new Set([
  VerificationStatus.INVALID_ENVIRONMENT,
  VerificationStatus.INVALID_APP_IDENTIFIER,
]);

async function withEnvironmentFallback<T>(
  decode: (environment: AppleEnvironment) => Promise<T>,
): Promise<T> {
  try {
    return await decode(Environment.PRODUCTION);
  } catch (err) {
    const status = statusOf(err);
    if (status === undefined || !WRONG_ENVIRONMENT.has(status)) {
      throw toVerificationError(err);
    }
  }
  try {
    return await decode(Environment.SANDBOX);
  } catch (err) {
    throw toVerificationError(err);
  }
}

/** Verifies a signedPayload against Apple's root CA, trying Production then Sandbox (App Review and TestFlight). */
export async function verifyNotification(
  signedPayload: string,
): Promise<VerifiedNotification> {
  const config = readConfig();
  return withEnvironmentFallback((environment) =>
    decodeWith(environment, signedPayload, config),
  );
}

export interface VerifiedTransaction {
  transaction: JWSTransactionDecodedPayload;
  environment: AppleEnvironment;
}

/** Verifies a StoreKit `Transaction.jwsRepresentation` sent by the iOS app, with the same environment fallback. */
export async function verifyTransaction(
  signedTransaction: string,
): Promise<VerifiedTransaction> {
  const config = readConfig();
  return withEnvironmentFallback(async (environment) => ({
    transaction: await verifierFor(environment, config).verifyAndDecodeTransaction(
      signedTransaction,
    ),
    environment,
  }));
}
