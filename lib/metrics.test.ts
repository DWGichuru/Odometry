import { describe, expect, it } from "vitest";
import type { SubscriptionRow } from "./admin-subscriptions";
import {
  deletionCounts,
  snapshotPoints,
  summarizeHistory,
  utcDay,
  utcMonthKey,
  utcMonthStart,
} from "./metrics";

const LAST_MOMENT = new Date("2026-12-31T23:59:59.999Z");
const NEXT_MOMENT = new Date("2027-01-01T00:00:00.000Z");

describe("UTC date helpers", () => {
  it("changes day at UTC midnight", () => {
    expect(utcDay(LAST_MOMENT)).toEqual(new Date("2026-12-31T00:00:00Z"));
    expect(utcDay(NEXT_MOMENT)).toEqual(NEXT_MOMENT);
  });

  it("uses the UTC day, not the day in the time's own offset", () => {
    expect(utcDay(new Date("2026-12-18T20:00:00-08:00"))).toEqual(new Date("2026-12-19T00:00:00Z"));
  });

  it("changes month and year at UTC midnight", () => {
    expect(utcMonthStart(LAST_MOMENT)).toEqual(new Date("2026-12-01T00:00:00Z"));
    expect(utcMonthStart(NEXT_MOMENT)).toEqual(NEXT_MOMENT);
    expect(utcMonthKey(LAST_MOMENT)).toBe("2026-12");
    expect(utcMonthKey(NEXT_MOMENT)).toBe("2027-01");
  });

  it("handles a leap day", () => {
    const leapDay = new Date("2028-02-29T12:00:00Z");
    expect(utcDay(leapDay)).toEqual(new Date("2028-02-29T00:00:00Z"));
    expect(utcMonthStart(leapDay)).toEqual(new Date("2028-02-01T00:00:00Z"));
  });
});

describe("deletionCounts", () => {
  const NOW = new Date("2026-12-18T12:00:00Z");
  const createdAt = new Date("2026-10-31T23:59:59Z");
  const TRIAL: SubscriptionRow = {
    status: "trialing",
    provider: null,
    appleEnvironment: null,
    freeTrialEndsAt: new Date("2027-01-01T00:00:00Z"),
    isLifetimeFree: false,
  };

  it("counts the total by day and each breakdown by month", () => {
    expect(deletionCounts({ createdAt, subscription: TRIAL }, NOW)).toEqual([
      { day: new Date("2026-12-18"), metric: "account_deletions", dimension: "", value: 1 },
      { day: new Date("2026-12-01"), metric: "account_deletions_by_cohort", dimension: "2026-10", value: 1 },
      { day: new Date("2026-12-01"), metric: "account_deletions_by_state", dimension: "trial", value: 1 },
    ]);
  });

  it.each<[string, Partial<SubscriptionRow>]>([
    ["trial", {}],
    ["expired", { freeTrialEndsAt: new Date("2026-12-01T00:00:00Z") }],
    ["paying", { provider: "STRIPE", status: "active" }],
    ["pastDue", { provider: "STRIPE", status: "past_due" }],
    ["canceled", { provider: "APPLE", status: "canceled" }],
    ["sandbox", { provider: "APPLE", appleEnvironment: "Sandbox", status: "active" }],
    ["lifetime", { isLifetimeFree: true }],
  ])("records the %s state", (state, change) => {
    const counts = deletionCounts({ createdAt, subscription: { ...TRIAL, ...change } }, NOW);
    expect(counts[2].dimension).toBe(state);
  });

  it("skips the state when there is no subscription", () => {
    const counts = deletionCounts({ createdAt, subscription: null }, NOW);
    expect(counts.map((count) => count.metric)).toEqual([
      "account_deletions",
      "account_deletions_by_cohort",
    ]);
  });
});

describe("snapshotPoints", () => {
  const NOW = new Date("2026-12-18T18:30:00Z");
  const row = (change: Partial<SubscriptionRow> = {}): SubscriptionRow => ({
    status: "trialing",
    provider: null,
    appleEnvironment: null,
    freeTrialEndsAt: new Date("2027-01-01T00:00:00Z"),
    isLifetimeFree: false,
    ...change,
  });
  const values = (accounts: number, rows: SubscriptionRow[]) =>
    Object.fromEntries(
      snapshotPoints(accounts, rows, NOW).map((p) => [`${p.metric}:${p.dimension}`, p.value]),
    );

  it("writes every figure as zero when there are no accounts", () => {
    expect(values(0, [])).toEqual({
      "accounts:": 0,
      "accounts_by_state:lifetime": 0,
      "accounts_by_state:sandbox": 0,
      "accounts_by_state:paying": 0,
      "accounts_by_state:pastDue": 0,
      "accounts_by_state:canceled": 0,
      "accounts_by_state:trial": 0,
      "accounts_by_state:expired": 0,
      "paying_by_provider:STRIPE": 0,
      "paying_by_provider:APPLE": 0,
    });
  });

  it("splits payers by provider, leaving out App Store sandbox purchases", () => {
    const result = values(5, [
      row(),
      row({ provider: "STRIPE", status: "active" }),
      row({ provider: "STRIPE", status: "past_due" }),
      row({ provider: "APPLE", status: "active", appleEnvironment: "Production" }),
      row({ provider: "APPLE", status: "active", appleEnvironment: "Sandbox" }),
    ]);

    expect(result).toMatchObject({
      "accounts:": 5,
      "accounts_by_state:paying": 2,
      "accounts_by_state:pastDue": 1,
      "accounts_by_state:sandbox": 1,
      "accounts_by_state:trial": 1,
      "paying_by_provider:STRIPE": 1,
      "paying_by_provider:APPLE": 1,
    });
  });

  it("uses the UTC day of the run", () => {
    const days = snapshotPoints(0, [], NOW).map((p) => p.day.toISOString());
    expect(new Set(days)).toEqual(new Set(["2026-12-18T00:00:00.000Z"]));
  });
});

describe("summarizeHistory", () => {
  const day = (iso: string) => new Date(`${iso}T00:00:00Z`);

  it("reports no dates before anything is counted", () => {
    expect(summarizeHistory([], 0)).toEqual({
      countingSince: null,
      lastSnapshot: null,
      deleted: 0,
      deletedWhilePaying: 0,
    });
  });

  it("starts at the earliest count and takes the snapshot date from snapshots only", () => {
    const history = summarizeHistory(
      [
        { metric: "accounts", firstDay: day("2026-12-20"), lastDay: day("2026-12-28"), sum: 90 },
        { metric: "signups", firstDay: day("2026-12-19"), lastDay: day("2026-12-30"), sum: 12 },
        { metric: "account_deletions", firstDay: day("2026-12-22"), lastDay: day("2026-12-31"), sum: 3 },
      ],
      1,
    );

    expect(history).toEqual({
      countingSince: day("2026-12-19"),
      lastSnapshot: day("2026-12-28"),
      deleted: 3,
      deletedWhilePaying: 1,
    });
  });

  it("knows counting has started even when no snapshot has run", () => {
    const history = summarizeHistory(
      [{ metric: "signups", firstDay: day("2026-12-19"), lastDay: day("2026-12-19"), sum: 1 }],
      0,
    );
    expect(history).toMatchObject({ countingSince: day("2026-12-19"), lastSnapshot: null, deleted: 0 });
  });
});
