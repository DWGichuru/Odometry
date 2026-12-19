import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockPrisma, mockDeleteCustomer, mockCompare } = vi.hoisted(() => ({
  mockPrisma: {
    user: { create: vi.fn(), findUnique: vi.fn(), delete: vi.fn() },
    verificationToken: { deleteMany: vi.fn() },
    $executeRaw: vi.fn(),
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
  },
  mockDeleteCustomer: vi.fn(),
  mockCompare: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/stripe", () => ({ deleteCustomer: mockDeleteCustomer }));
vi.mock("@/lib/alert", () => ({ alertOnFailure: vi.fn() }));
vi.mock("bcryptjs", () => ({ default: { compare: mockCompare } }));

import { alertOnFailure } from "@/lib/alert";
import { createAccount, deleteAccount } from "@/lib/services/account";

const SUBSCRIPTION = {
  id: "sub-1",
  stripeCustomerId: "cus_1" as string | null,
  status: "active",
  provider: "STRIPE",
  appleEnvironment: null,
  freeTrialEndsAt: new Date("2026-11-30T00:00:00Z"),
  isLifetimeFree: false,
};
const CREDENTIALS_USER = {
  email: "driver@example.com",
  createdAt: new Date("2026-10-31T00:00:00Z"),
  credential: { hashedPassword: "hash" },
  subscription: SUBSCRIPTION,
};
const GOOGLE_USER = {
  ...CREDENTIALS_USER,
  credential: null,
  subscription: { ...SUBSCRIPTION, stripeCustomerId: null },
};

/** The subscription as the deletion transaction finds it, after Stripe has been called. */
function locked(overrides: Record<string, unknown>) {
  mockPrisma.$queryRaw.mockResolvedValue([{ ...SUBSCRIPTION, email: "driver@example.com", ...overrides }]);
}

const counted = () =>
  mockPrisma.$executeRaw.mock.calls.map(([, , metric, dimension]) => [metric, dimension]);

beforeEach(() => {
  vi.clearAllMocks();
  mockPrisma.user.findUnique.mockResolvedValue(CREDENTIALS_USER);
  mockPrisma.user.delete.mockReturnValue("delete-user");
  mockPrisma.verificationToken.deleteMany.mockReturnValue("delete-tokens");
  mockPrisma.$executeRaw.mockReturnValue("add-count");
  mockPrisma.$transaction.mockImplementation(async (work: unknown) =>
    typeof work === "function" ? work(mockPrisma) : [],
  );
  locked({ status: "canceled" });
  mockCompare.mockResolvedValue(true);
  mockDeleteCustomer.mockResolvedValue(undefined);
});

describe("deleteAccount", () => {
  it("deletes the Stripe customer, then the user and its verification tokens", async () => {
    expect(await deleteAccount("user-1", "secret")).toEqual({ success: true });

    expect(mockCompare).toHaveBeenCalledWith("secret", "hash");
    expect(mockDeleteCustomer).toHaveBeenCalledWith("cus_1");
    expect(mockPrisma.verificationToken.deleteMany).toHaveBeenCalledWith({
      where: { identifier: "driver@example.com" },
    });
    expect(mockPrisma.user.delete).toHaveBeenCalledWith({ where: { id: "user-1" } });
    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
    expect(mockPrisma.$executeRaw).toHaveBeenCalledTimes(3);
    expect(mockPrisma.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
      mockPrisma.$executeRaw.mock.invocationCallOrder[0],
    );
    expect(mockDeleteCustomer.mock.invocationCallOrder[0]).toBeLessThan(
      mockPrisma.$transaction.mock.invocationCallOrder[0],
    );
  });

  it("skips Stripe when the user never had a customer", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...CREDENTIALS_USER,
      subscription: { ...SUBSCRIPTION, stripeCustomerId: null },
    });

    expect(await deleteAccount("user-1", "secret")).toEqual({ success: true });
    expect(mockDeleteCustomer).not.toHaveBeenCalled();
    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it("does not need a password for a Google-only user", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(GOOGLE_USER);

    expect(await deleteAccount("user-1")).toEqual({ success: true });
    expect(mockCompare).not.toHaveBeenCalled();
    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it("requires a password for a credentials user", async () => {
    expect(await deleteAccount("user-1")).toMatchObject({ code: "VALIDATION_ERROR" });
    expect(mockDeleteCustomer).not.toHaveBeenCalled();
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it("rejects a wrong password without touching Stripe or the database", async () => {
    mockCompare.mockResolvedValue(false);

    expect(await deleteAccount("user-1", "wrong")).toMatchObject({ code: "UNPROCESSABLE" });
    expect(mockDeleteCustomer).not.toHaveBeenCalled();
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it("keeps the user when Stripe fails", async () => {
    mockDeleteCustomer.mockRejectedValue(new Error("stripe down"));

    expect(await deleteAccount("user-1", "secret")).toMatchObject({ code: "UPSTREAM_ERROR" });
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it("counts the state from before Stripe cancels the subscription", async () => {
    const subscription = { ...SUBSCRIPTION };
    mockPrisma.user.findUnique.mockResolvedValue({ ...CREDENTIALS_USER, subscription });
    mockDeleteCustomer.mockImplementation(async () => {
      subscription.status = "canceled";
    });

    await deleteAccount("user-1", "secret");

    expect(counted()).toEqual([
      ["account_deletions", ""],
      ["account_deletions_by_cohort", "2026-10"],
      ["account_deletions_by_state", "paying"],
    ]);
  });

  it("counts a subscription that is still live as ended by the deletion", async () => {
    locked({ status: "active" });

    expect(await deleteAccount("user-1", "secret")).toEqual({ success: true });
    expect(counted().slice(3)).toEqual([
      ["subscriptions_ended", "STRIPE"],
      ["subscriptions_ended_by_reason", "account_deleted"],
    ]);
  });

  it.each([
    ["Stripe's webhook already counted the end", { status: "canceled" }],
    ["the driver only had an app trial", { provider: null, status: "trialing" }],
    ["the account was lifetime-free", { isLifetimeFree: true }],
    ["it was an Apple Sandbox purchase", { provider: "APPLE", appleEnvironment: "Sandbox" }],
  ])("doesn't count an ended subscription when %s", async (_name, overrides) => {
    locked(overrides);

    expect(await deleteAccount("user-1", "secret")).toEqual({ success: true });
    expect(counted()).toHaveLength(3);
    expect(mockPrisma.user.delete).toHaveBeenCalledOnce();
  });

  it("counts a Stripe subscription whose driver once used Apple's Sandbox", async () => {
    locked({ status: "active", appleEnvironment: "Sandbox" });

    await deleteAccount("user-1", "secret");
    expect(counted()).toContainEqual(["subscriptions_ended", "STRIPE"]);
  });

  it("deletes an account that has no subscription", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ ...CREDENTIALS_USER, subscription: null });

    expect(await deleteAccount("user-1", "secret")).toEqual({ success: true });
    expect(mockPrisma.$queryRaw).not.toHaveBeenCalled();
    expect(mockPrisma.user.delete).toHaveBeenCalledOnce();
  });

  it("deletes an internal account without counting it", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ ...CREDENTIALS_USER, email: "e2e@odometry.dev" });

    expect(await deleteAccount("user-1", "secret")).toEqual({ success: true });
    expect(mockPrisma.$transaction).toHaveBeenCalledExactlyOnceWith(["delete-tokens", "delete-user"]);
  });

  it("still deletes the account when the count fails, and alerts", async () => {
    const error = new Error("count failed");
    mockPrisma.$transaction.mockRejectedValueOnce(error);

    expect(await deleteAccount("user-1", "secret")).toEqual({ success: true });
    expect(mockPrisma.$transaction).toHaveBeenLastCalledWith(["delete-tokens", "delete-user"]);
    expect(alertOnFailure).toHaveBeenCalledExactlyOnceWith(expect.any(String), error);
  });

  it("returns NOT_FOUND when the user is already gone", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(null);

    expect(await deleteAccount("user-1", "secret")).toMatchObject({ code: "NOT_FOUND" });
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });
});

describe("createAccount", () => {
  const ACCOUNT = {
    name: "Driver",
    email: "driver@example.com",
    hashedPassword: "hash",
    currency: "CAD",
    distanceUnit: "KM" as const,
  };
  const USER = { id: "user-1" };

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-18T12:00:00Z") });
    vi.stubEnv("ADMIN_EMAILS", "owner@example.com");
    mockPrisma.user.create.mockReturnValue("create-user");
    mockPrisma.$executeRaw.mockReturnValue("add-count");
    mockPrisma.$transaction.mockImplementation(async (queries: string[]) =>
      queries.map((query) => (query === "create-user" ? USER : 1)),
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("creates the account with a one-month trial and counts it in one transaction", async () => {
    expect(await createAccount(ACCOUNT)).toBe(USER);

    expect(mockPrisma.user.create).toHaveBeenCalledWith({
      data: {
        name: "Driver",
        email: "driver@example.com",
        currency: "CAD",
        distanceUnit: "KM",
        credential: { create: { hashedPassword: "hash" } },
        subscription: {
          create: { freeTrialEndsAt: new Date("2027-01-18T12:00:00Z"), status: "trialing" },
        },
      },
    });
    expect(mockPrisma.$transaction).toHaveBeenCalledExactlyOnceWith(["add-count", "create-user"]);
    expect(mockPrisma.$executeRaw.mock.calls[0].slice(1)).toEqual(["2026-12-18", "signups", "", 1]);
  });

  it.each(["owner@example.com", "demo@odometry.app", "e2e@odometry.dev"])(
    "creates %s without counting it",
    async (email) => {
      expect(await createAccount({ ...ACCOUNT, email })).toBe(USER);
      expect(mockPrisma.$transaction).toHaveBeenCalledExactlyOnceWith(["create-user"]);
    },
  );

  it("still creates the account when the count fails, and alerts", async () => {
    const error = new Error("count failed");
    mockPrisma.$transaction.mockRejectedValueOnce(error);

    expect(await createAccount(ACCOUNT)).toBe(USER);
    expect(mockPrisma.$transaction).toHaveBeenLastCalledWith(["create-user"]);
    expect(alertOnFailure).toHaveBeenCalledExactlyOnceWith(expect.any(String), error);
  });

  it("throws for a duplicate email without counting or alerting", async () => {
    mockPrisma.$transaction.mockRejectedValue(new Error("Unique constraint failed"));

    await expect(createAccount(ACCOUNT)).rejects.toThrow("Unique constraint failed");
    expect(mockPrisma.$transaction).toHaveBeenLastCalledWith(["create-user"]);
    expect(alertOnFailure).not.toHaveBeenCalled();
  });
});
