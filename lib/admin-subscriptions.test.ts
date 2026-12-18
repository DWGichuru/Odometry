import { describe, expect, it } from "vitest";
import {
  subscriptionState,
  summarizeSubscriptions,
  type SubscriptionRow,
} from "./admin-subscriptions";

const now = new Date("2026-12-18T12:00:00Z");
const DAY = 86_400_000;
const fromNow = (ms: number) => new Date(now.getTime() + ms);

function row(overrides: Partial<SubscriptionRow> = {}): SubscriptionRow {
  return {
    status: "trialing",
    provider: null,
    appleEnvironment: null,
    freeTrialEndsAt: fromNow(20 * DAY),
    isLifetimeFree: false,
    ...overrides,
  };
}

describe("subscriptionState", () => {
  it.each([
    ["active", "paying"],
    ["past_due", "pastDue"],
    ["canceled", "canceled"],
  ] as const)("maps a subscriber's %s status to %s, even mid-trial", (status, state) => {
    expect(subscriptionState(row({ provider: "STRIPE", status }), now)).toBe(state);
    expect(
      subscriptionState(row({ provider: "APPLE", appleEnvironment: "Production", status }), now),
    ).toBe(state);
  });

  it("ends a trial at the exact end time, whatever the status says", () => {
    expect(subscriptionState(row({ freeTrialEndsAt: fromNow(1) }), now)).toBe("trial");
    expect(subscriptionState(row({ freeTrialEndsAt: now }), now)).toBe("expired");
  });

  it("does not count an active status without a provider as paying", () => {
    expect(subscriptionState(row({ status: "active" }), now)).toBe("trial");
  });

  it("puts lifetime-free ahead of everything else", () => {
    const lifetime = { isLifetimeFree: true, status: "active" } as const;
    expect(subscriptionState(row({ ...lifetime, provider: "STRIPE" }), now)).toBe("lifetime");
    expect(
      subscriptionState(row({ ...lifetime, provider: "APPLE", appleEnvironment: "Sandbox" }), now),
    ).toBe("lifetime");
  });

  it("sets App Store sandbox purchases apart, unless the driver has moved to Stripe", () => {
    const sandbox = { status: "active", appleEnvironment: "Sandbox" } as const;
    expect(subscriptionState(row({ ...sandbox, provider: "APPLE" }), now)).toBe("sandbox");
    expect(subscriptionState(row({ ...sandbox, provider: "STRIPE" }), now)).toBe("paying");
  });
});

describe("summarizeSubscriptions", () => {
  it("is all zeros with no accounts", () => {
    expect(summarizeSubscriptions([], now)).toEqual({
      trials: 0,
      trialsEndingSoon: 0,
      expiredTrials: 0,
      paying: { total: 0, stripe: 0, apple: 0 },
      pastDue: 0,
      canceled: 0,
      conversion: { converted: 0, ended: 0, rate: null },
      estimatedMrrUsd: 0,
    });
  });

  it("includes a trial ending exactly 7 days from now, but not a moment later", () => {
    const rows = [
      row({ freeTrialEndsAt: fromNow(7 * DAY) }),
      row({ freeTrialEndsAt: fromNow(7 * DAY + 1) }),
    ];
    expect(summarizeSubscriptions(rows, now)).toMatchObject({ trials: 2, trialsEndingSoon: 1 });
  });

  it("counts each account once and leaves out lifetime and sandbox accounts", () => {
    const rows = [
      row(),
      row({ freeTrialEndsAt: fromNow(-DAY) }),
      // Would also be ending soon if a payer were counted as a trial.
      row({ provider: "STRIPE", status: "active", freeTrialEndsAt: fromNow(DAY) }),
      row({ provider: "STRIPE", status: "active" }),
      row({ provider: "APPLE", appleEnvironment: "Production", status: "active" }),
      row({ provider: "APPLE", appleEnvironment: "Sandbox", status: "active" }),
      row({ provider: "STRIPE", status: "past_due" }),
      row({ provider: "STRIPE", status: "canceled" }),
      row({ isLifetimeFree: true, status: "active" }),
    ];
    expect(summarizeSubscriptions(rows, now)).toMatchObject({
      trials: 1,
      trialsEndingSoon: 0,
      expiredTrials: 1,
      paying: { total: 3, stripe: 2, apple: 1 },
      pastDue: 1,
      canceled: 1,
    });
  });

  it("converts anyone who ever subscribed, including past due and canceled drivers", () => {
    const ended = { freeTrialEndsAt: fromNow(-DAY) };
    const rows = [
      row(ended),
      row({ ...ended, provider: "STRIPE", status: "active" }),
      row({ ...ended, provider: "STRIPE", status: "past_due" }),
      row({ ...ended, provider: "APPLE", appleEnvironment: "Production", status: "canceled" }),
    ];
    expect(summarizeSubscriptions(rows, now).conversion).toEqual({
      converted: 3,
      ended: 4,
      rate: 0.75,
    });
  });

  it("holds a mid-trial subscriber out of conversion until the moment the trial ends", () => {
    const payer = { provider: "STRIPE", status: "active" } as const;
    const midTrial = summarizeSubscriptions([row({ ...payer, freeTrialEndsAt: fromNow(1) })], now);
    expect(midTrial.conversion).toEqual({ converted: 0, ended: 0, rate: null });
    expect(midTrial.paying.total).toBe(1);

    const atEnd = summarizeSubscriptions([row({ ...payer, freeTrialEndsAt: now })], now);
    expect(atEnd.conversion).toEqual({ converted: 1, ended: 1, rate: 1 });
  });

  it("leaves lifetime and sandbox accounts out of conversion and MRR", () => {
    const ended = { freeTrialEndsAt: fromNow(-DAY), status: "active" } as const;
    const rows = [
      row({ ...ended, isLifetimeFree: true }),
      row({ ...ended, provider: "APPLE", appleEnvironment: "Sandbox" }),
    ];
    expect(summarizeSubscriptions(rows, now)).toMatchObject({
      conversion: { converted: 0, ended: 0, rate: null },
      estimatedMrrUsd: 0,
    });
  });

  it("estimates MRR from paying drivers only", () => {
    const rows = [
      row({ provider: "STRIPE", status: "active" }),
      row({ provider: "APPLE", appleEnvironment: "Production", status: "active" }),
      row({ provider: "STRIPE", status: "past_due" }),
      row({ provider: "STRIPE", status: "canceled" }),
      row(),
    ];
    expect(summarizeSubscriptions(rows, now).estimatedMrrUsd).toBeCloseTo(7.98);
  });
});
