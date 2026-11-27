import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  Environment,
  VerificationException,
  VerificationStatus,
} from "@apple/app-store-server-library";

const { behaviour, constructed } = vi.hoisted(() => ({
  behaviour: new Map<string, () => unknown>(),
  constructed: [] as unknown[][],
}));

vi.mock("@apple/app-store-server-library", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@apple/app-store-server-library")>();
  class SignedDataVerifier {
    constructor(...args: unknown[]) {
      constructed.push(args);
      this.environment = args[2] as string;
    }
    environment: string;
    async verifyAndDecodeNotification() {
      const run = behaviour.get(this.environment);
      if (!run) throw new Error(`no behaviour for ${this.environment}`);
      return run();
    }
    async verifyAndDecodeTransaction(jws: string) {
      const run = behaviour.get(`tx:${this.environment}`);
      if (run) return run();
      return { decodedFrom: jws, environment: this.environment };
    }
    async verifyAndDecodeRenewalInfo(jws: string) {
      return { decodedFrom: jws };
    }
  }
  return { ...actual, SignedDataVerifier };
});

import {
  AppleConfigError,
  AppleVerificationError,
  verifyNotification,
  verifyTransaction,
} from "@/lib/apple";

const NOTIFICATION = {
  notificationType: "DID_RENEW",
  data: { signedTransactionInfo: "tx.jws", signedRenewalInfo: "renewal.jws" },
};

function rejectWith(status: VerificationStatus) {
  return () => {
    throw new VerificationException(status);
  };
}

beforeEach(() => {
  vi.stubEnv("APPLE_BUNDLE_ID", "app.odometry");
  vi.stubEnv("APPLE_APP_ID", "1234567890");
  behaviour.clear();
  constructed.length = 0;
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("verifyNotification", () => {
  it("accepts a Production payload without trying Sandbox", async () => {
    behaviour.set(Environment.PRODUCTION, () => NOTIFICATION);

    const result = await verifyNotification("payload");

    expect(result.environment).toBe(Environment.PRODUCTION);
    expect(result.notification).toBe(NOTIFICATION);
    expect(result.transaction).toEqual({
      decodedFrom: "tx.jws",
      environment: Environment.PRODUCTION,
    });
    expect(result.renewalInfo).toEqual({ decodedFrom: "renewal.jws" });
    expect(constructed).toHaveLength(1);
    expect(constructed[0].slice(1)).toEqual([
      true,
      Environment.PRODUCTION,
      "app.odometry",
      1234567890,
    ]);
  });

  it.each([
    VerificationStatus.INVALID_ENVIRONMENT,
    VerificationStatus.INVALID_APP_IDENTIFIER,
  ])("falls back to Sandbox when Production fails with status %s", async (status) => {
    behaviour.set(Environment.PRODUCTION, rejectWith(status));
    behaviour.set(Environment.SANDBOX, () => NOTIFICATION);

    const result = await verifyNotification("payload");

    expect(result.environment).toBe(Environment.SANDBOX);
    expect(result.transaction).toMatchObject({ environment: Environment.SANDBOX });
  });

  it("omits transaction and renewal info when the notification has none", async () => {
    behaviour.set(Environment.PRODUCTION, () => ({ notificationType: "TEST" }));

    const result = await verifyNotification("payload");

    expect(result.transaction).toBeUndefined();
    expect(result.renewalInfo).toBeUndefined();
  });

  it("rejects a bad signature without trying Sandbox", async () => {
    behaviour.set(
      Environment.PRODUCTION,
      rejectWith(VerificationStatus.VERIFICATION_FAILURE),
    );

    const err = await verifyNotification("payload").catch((e) => e);

    expect(err).toBeInstanceOf(AppleVerificationError);
    expect(err.status).toBe(VerificationStatus.VERIFICATION_FAILURE);
    expect(err.retryable).toBe(false);
    expect(constructed).toHaveLength(1);
  });

  it("rejects a bundle ID mismatch in both environments", async () => {
    behaviour.set(
      Environment.PRODUCTION,
      rejectWith(VerificationStatus.INVALID_APP_IDENTIFIER),
    );
    behaviour.set(
      Environment.SANDBOX,
      rejectWith(VerificationStatus.INVALID_APP_IDENTIFIER),
    );

    const err = await verifyNotification("payload").catch((e) => e);

    expect(err).toBeInstanceOf(AppleVerificationError);
    expect(err.status).toBe(VerificationStatus.INVALID_APP_IDENTIFIER);
    expect(constructed).toHaveLength(2);
  });

  it("flags a revocation-check outage as retryable", async () => {
    behaviour.set(
      Environment.PRODUCTION,
      rejectWith(VerificationStatus.RETRYABLE_VERIFICATION_FAILURE),
    );

    const err = await verifyNotification("payload").catch((e) => e);

    expect(err).toBeInstanceOf(AppleVerificationError);
    expect(err.retryable).toBe(true);
  });

  it("wraps a non-Apple error as a non-retryable verification failure", async () => {
    behaviour.set(Environment.PRODUCTION, () => {
      throw new Error("malformed");
    });

    const err = await verifyNotification("payload").catch((e) => e);

    expect(err).toBeInstanceOf(AppleVerificationError);
    expect(err.status).toBeUndefined();
    expect(err.retryable).toBe(false);
  });

  it.each(["APPLE_BUNDLE_ID", "APPLE_APP_ID"])(
    "throws a config error when %s is missing",
    async (name) => {
      vi.stubEnv(name, "");

      await expect(verifyNotification("payload")).rejects.toThrow(AppleConfigError);
      await expect(verifyNotification("payload")).rejects.toThrow(name);
      expect(constructed).toHaveLength(0);
    },
  );

  it("throws a config error when APPLE_APP_ID is not numeric", async () => {
    vi.stubEnv("APPLE_APP_ID", "app.odometry");

    await expect(verifyNotification("payload")).rejects.toThrow(AppleConfigError);
  });
});

describe("verifyTransaction", () => {
  const TX = { originalTransactionId: "1000", productId: "pro.monthly" };

  it("accepts a Production transaction without trying Sandbox", async () => {
    behaviour.set(`tx:${Environment.PRODUCTION}`, () => TX);

    const result = await verifyTransaction("tx.jws");

    expect(result).toEqual({ transaction: TX, environment: Environment.PRODUCTION });
    expect(constructed).toHaveLength(1);
  });

  it("falls back to Sandbox on a wrong-environment failure", async () => {
    behaviour.set(
      `tx:${Environment.PRODUCTION}`,
      rejectWith(VerificationStatus.INVALID_ENVIRONMENT),
    );
    behaviour.set(`tx:${Environment.SANDBOX}`, () => TX);

    const result = await verifyTransaction("tx.jws");

    expect(result.environment).toBe(Environment.SANDBOX);
    expect(constructed).toHaveLength(2);
  });

  it("rejects a bad signature as non-retryable without trying Sandbox", async () => {
    behaviour.set(
      `tx:${Environment.PRODUCTION}`,
      rejectWith(VerificationStatus.VERIFICATION_FAILURE),
    );

    const err = await verifyTransaction("tx.jws").catch((e) => e);

    expect(err).toBeInstanceOf(AppleVerificationError);
    expect(err.retryable).toBe(false);
    expect(constructed).toHaveLength(1);
  });

  it("flags a revocation-check outage as retryable", async () => {
    behaviour.set(
      `tx:${Environment.PRODUCTION}`,
      rejectWith(VerificationStatus.RETRYABLE_VERIFICATION_FAILURE),
    );

    const err = await verifyTransaction("tx.jws").catch((e) => e);

    expect(err).toBeInstanceOf(AppleVerificationError);
    expect(err.retryable).toBe(true);
  });

  it("throws a config error when env vars are missing", async () => {
    vi.stubEnv("APPLE_BUNDLE_ID", "");

    await expect(verifyTransaction("tx.jws")).rejects.toThrow(AppleConfigError);
    expect(constructed).toHaveLength(0);
  });
});
