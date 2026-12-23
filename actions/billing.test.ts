import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockPrisma, mockTrack } = vi.hoisted(() => ({
  mockTrack: vi.fn(),
  mockPrisma: {
    subscription: { findUnique: vi.fn(), update: vi.fn() },
  },
}));

vi.mock("@/lib/prisma", () => ({
  prisma: mockPrisma,
}));

vi.mock("@/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

vi.mock("@/lib/alert", () => ({
  alertOnFailure: vi.fn(),
}));

vi.mock("@/lib/events/track", () => ({ track: mockTrack }));

vi.mock("@/lib/stripe", async (importOriginal) => ({
  ActiveSubscriptionError: (await importOriginal<typeof import("@/lib/stripe")>())
    .ActiveSubscriptionError,
  createCheckoutSession: vi.fn(),
  createPortalSession: vi.fn(),
  customerExists: vi.fn(),
  createCustomer: vi.fn(),
}));

import { auth } from "@/auth";
import { alertOnFailure } from "@/lib/alert";
import {
  ActiveSubscriptionError,
  createCheckoutSession,
  createCustomer,
  createPortalSession,
  customerExists,
} from "@/lib/stripe";
import { checkoutAction, portalAction } from "@/actions/billing";
import { createCheckoutUrl, createPortalUrl } from "@/lib/services/billing";

function mockAuth(userId: string | null) {
  vi.mocked(auth).mockResolvedValue(
    userId
      ? ({ user: { id: userId, email: "driver@example.com", name: "Driver" } } as never)
      : null,
  );
}

describe("checkoutAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("redirects to sign-in when unauthenticated", async () => {
    mockAuth(null);

    await expect(checkoutAction()).rejects.toThrow("REDIRECT:/sign-in");
    expect(createCheckoutSession).not.toHaveBeenCalled();
  });

  it("blocks checkout when the user already has a live subscription", async () => {
    mockAuth("user-1");
    vi.mocked(mockPrisma.subscription.findUnique).mockResolvedValue({
      stripeCustomerId: "cus_1",
      stripeSubscriptionId: "sub_1",
      status: "trialing",
    });

    await expect(checkoutAction()).rejects.toThrow(
      "REDIRECT:/billing?checkout=already-subscribed",
    );
    expect(createCheckoutSession).not.toHaveBeenCalled();
  });

  it("blocks checkout when the live subscription is active", async () => {
    mockAuth("user-1");
    vi.mocked(mockPrisma.subscription.findUnique).mockResolvedValue({
      stripeCustomerId: "cus_1",
      stripeSubscriptionId: "sub_1",
      status: "active",
    });

    await expect(checkoutAction()).rejects.toThrow(
      "REDIRECT:/billing?checkout=already-subscribed",
    );
    expect(createCheckoutSession).not.toHaveBeenCalled();
  });

  it("allows checkout for a trialing user with a valid stored customer id", async () => {
    mockAuth("user-1");
    vi.mocked(mockPrisma.subscription.findUnique).mockResolvedValue({
      stripeCustomerId: "cus_1",
      stripeSubscriptionId: null,
      status: "trialing",
    });
    vi.mocked(customerExists).mockResolvedValue(true);
    vi.mocked(createCheckoutSession).mockResolvedValue({
      url: "https://checkout.stripe.com/session_1",
    } as never);

    await expect(checkoutAction()).rejects.toThrow(
      "REDIRECT:https://checkout.stripe.com/session_1",
    );
    expect(createCustomer).not.toHaveBeenCalled();
    expect(mockPrisma.subscription.update).not.toHaveBeenCalled();
    expect(createCheckoutSession).toHaveBeenCalledWith({ customerId: "cus_1" });
  });

  it("allows checkout again once the prior subscription is canceled", async () => {
    mockAuth("user-1");
    vi.mocked(mockPrisma.subscription.findUnique).mockResolvedValue({
      stripeCustomerId: "cus_1",
      stripeSubscriptionId: "sub_1",
      status: "canceled",
    });
    vi.mocked(customerExists).mockResolvedValue(true);
    vi.mocked(createCheckoutSession).mockResolvedValue({
      url: "https://checkout.stripe.com/session_2",
    } as never);

    await expect(checkoutAction()).rejects.toThrow(
      "REDIRECT:https://checkout.stripe.com/session_2",
    );
    expect(createCheckoutSession).toHaveBeenCalled();
  });

  it("recreates and persists the Stripe customer when the stored id no longer exists", async () => {
    mockAuth("user-1");
    vi.mocked(mockPrisma.subscription.findUnique).mockResolvedValue({
      stripeCustomerId: "cus_stale",
      stripeSubscriptionId: null,
      status: "trialing",
    });
    vi.mocked(customerExists).mockResolvedValue(false);
    vi.mocked(createCustomer).mockResolvedValue({ id: "cus_new" } as never);
    vi.mocked(createCheckoutSession).mockResolvedValue({
      url: "https://checkout.stripe.com/session_3",
    } as never);

    await expect(checkoutAction()).rejects.toThrow(
      "REDIRECT:https://checkout.stripe.com/session_3",
    );

    expect(customerExists).toHaveBeenCalledWith("cus_stale");
    expect(createCustomer).toHaveBeenCalledWith({
      email: "driver@example.com",
      name: "Driver",
    });
    expect(mockPrisma.subscription.update).toHaveBeenCalledWith({
      where: { userId: "user-1" },
      data: { stripeCustomerId: "cus_new" },
    });
    expect(createCheckoutSession).toHaveBeenCalledWith({ customerId: "cus_new" });
  });

  it("creates a Stripe customer when one was never stored", async () => {
    mockAuth("user-1");
    vi.mocked(mockPrisma.subscription.findUnique).mockResolvedValue({
      stripeCustomerId: null,
      stripeSubscriptionId: null,
      status: "trialing",
    });
    vi.mocked(createCustomer).mockResolvedValue({ id: "cus_new" } as never);
    vi.mocked(createCheckoutSession).mockResolvedValue({
      url: "https://checkout.stripe.com/session_4",
    } as never);

    await expect(checkoutAction()).rejects.toThrow(
      "REDIRECT:https://checkout.stripe.com/session_4",
    );

    expect(customerExists).not.toHaveBeenCalled();
    expect(createCustomer).toHaveBeenCalledWith({
      email: "driver@example.com",
      name: "Driver",
    });
    expect(createCheckoutSession).toHaveBeenCalledWith({ customerId: "cus_new" });
  });
});

describe("billing service failures", () => {
  const user = { id: "user-1", email: "driver@example.com", name: "Driver" };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(mockPrisma.subscription.findUnique).mockResolvedValue({
      stripeCustomerId: "cus_1",
      stripeSubscriptionId: null,
      status: "trialing",
    });
    vi.mocked(customerExists).mockResolvedValue(true);
  });

  it("returns UPSTREAM_ERROR and alerts when Stripe checkout throws", async () => {
    vi.mocked(createCheckoutSession).mockRejectedValue(new Error("Stripe is down"));

    expect(await createCheckoutUrl(user)).toEqual({
      code: "UPSTREAM_ERROR",
      error: "Could not open billing. Try again.",
    });
    expect(alertOnFailure).toHaveBeenCalled();
  });

  it("returns CONFLICT without alerting when Stripe already has a live subscription", async () => {
    vi.mocked(createCheckoutSession).mockRejectedValue(new ActiveSubscriptionError());

    expect(await createCheckoutUrl(user)).toMatchObject({ code: "CONFLICT" });
    expect(alertOnFailure).not.toHaveBeenCalled();
  });

  it("returns UPSTREAM_ERROR when the Stripe portal throws", async () => {
    vi.mocked(createPortalSession).mockRejectedValue(new Error("Stripe is down"));

    expect(await createPortalUrl("user-1")).toEqual({
      code: "UPSTREAM_ERROR",
      error: "Could not open billing. Try again.",
    });
    expect(alertOnFailure).toHaveBeenCalled();
  });

  it("redirects checkoutAction to already-subscribed on the Stripe live-sub error", async () => {
    mockAuth("user-1");
    vi.mocked(createCheckoutSession).mockRejectedValue(new ActiveSubscriptionError());

    await expect(checkoutAction()).rejects.toThrow(
      "REDIRECT:/billing?checkout=already-subscribed",
    );
  });

  it("does not redirect checkoutAction to already-subscribed on an upstream error", async () => {
    mockAuth("user-1");
    vi.mocked(createCheckoutSession).mockRejectedValue(new Error("Stripe is down"));

    await expect(checkoutAction()).rejects.toThrow("Could not open billing. Try again.");
  });
});

describe("App Store-backed subscriptions", () => {
  const user = { id: "user-1", email: "driver@example.com", name: "Driver" };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(customerExists).mockResolvedValue(true);
    vi.mocked(createCheckoutSession).mockResolvedValue({
      url: "https://checkout.stripe.com/session_apple",
    } as never);
    vi.mocked(createPortalSession).mockResolvedValue({
      url: "https://billing.stripe.com/portal_1",
    } as never);
  });

  function stored(provider: "APPLE" | "STRIPE" | null, status: string) {
    vi.mocked(mockPrisma.subscription.findUnique).mockResolvedValue({
      stripeCustomerId: "cus_1",
      stripeSubscriptionId: provider === "STRIPE" ? "sub_1" : null,
      status,
      provider,
    });
  }

  it.each(["active", "past_due"])("refuses checkout for an Apple %s row", async (status) => {
    stored("APPLE", status);

    expect(await createCheckoutUrl(user)).toEqual({
      code: "CONFLICT",
      error: "Your subscription is managed in the App Store.",
    });
    expect(createCheckoutSession).not.toHaveBeenCalled();
  });

  it("allows checkout once the Apple subscription is canceled", async () => {
    stored("APPLE", "canceled");

    expect(await createCheckoutUrl(user)).toEqual({
      success: true,
      data: { url: "https://checkout.stripe.com/session_apple" },
    });
  });

  it("refuses the Stripe portal for an Apple row, even with a stored customer", async () => {
    stored("APPLE", "canceled");

    expect(await createPortalUrl("user-1")).toMatchObject({ code: "CONFLICT" });
    expect(createPortalSession).not.toHaveBeenCalled();
  });

  it("sends the web portal action back to billing for an Apple row", async () => {
    mockAuth("user-1");
    stored("APPLE", "active");

    await expect(portalAction()).rejects.toThrow("REDIRECT:/billing");
  });

  it("still opens the portal for a Stripe row", async () => {
    stored("STRIPE", "active");

    expect(await createPortalUrl("user-1")).toEqual({
      success: true,
      data: { url: "https://billing.stripe.com/portal_1" },
    });
  });
});

describe("checkout_started event", () => {
  const user = { id: "user-1", email: "driver@example.com", name: "Driver" };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(customerExists).mockResolvedValue(true);
    vi.mocked(mockPrisma.subscription.findUnique).mockResolvedValue({
      stripeCustomerId: "cus_1",
      stripeSubscriptionId: null,
      status: "trialing",
      provider: null,
    });
  });

  it("records one checkout_started with no props when a checkout URL is created", async () => {
    vi.mocked(createCheckoutSession).mockResolvedValue({ url: "https://checkout.stripe.com/s" } as never);
    await createCheckoutUrl(user);
    expect(mockTrack).toHaveBeenCalledTimes(1);
    expect(mockTrack).toHaveBeenCalledWith("checkout_started", { userId: "user-1" });
  });

  it.each([
    ["Stripe throws", () => vi.mocked(createCheckoutSession).mockRejectedValue(new Error("down"))],
    ["Stripe returns no URL", () => vi.mocked(createCheckoutSession).mockResolvedValue({ url: null } as never)],
    [
      "already subscribed",
      () => vi.mocked(createCheckoutSession).mockRejectedValue(new ActiveSubscriptionError()),
    ],
  ])("records nothing when %s", async (_case, arrange) => {
    arrange();
    await createCheckoutUrl(user);
    expect(mockTrack).not.toHaveBeenCalled();
  });
});
