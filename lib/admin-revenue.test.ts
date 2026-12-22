import { describe, expect, it } from "vitest";
import {
  accountsBySubscription,
  comparePayers,
  formatShare,
  gainedLostByMonth,
  mrrByMonth,
  payersKept,
  payersKeptAllTime,
  payersOnDay,
  providerTable,
  renewalOff,
  summarizeSubscribers,
  trialToPaid,
  type HistoryEvent,
  type MetricRow,
} from "./admin-revenue";
import type { SubscriptionRow } from "./admin-subscriptions";

const now = new Date("2026-12-21T12:00:00Z");
const DAY = 86_400_000;
const daysAgo = (days: number) => new Date(now.getTime() - days * DAY);

function row(overrides: Partial<SubscriptionRow> = {}): SubscriptionRow {
  return {
    status: "trialing",
    provider: null,
    appleEnvironment: null,
    freeTrialEndsAt: daysAgo(-20),
    isLifetimeFree: false,
    ...overrides,
  };
}

const subscriber = (status: SubscriptionRow["status"], provider: "STRIPE" | "APPLE" = "STRIPE") =>
  row({ status, provider, appleEnvironment: provider === "APPLE" ? "Production" : null });

/** Trials that ended `days` ago, `subscribed` of them with a provider. */
function endedTrials(days: number, total: number, subscribed: number): SubscriptionRow[] {
  return Array.from({ length: total }, (_, i) =>
    i < subscribed
      ? { ...subscriber("active"), freeTrialEndsAt: daysAgo(days) }
      : row({ freeTrialEndsAt: daysAgo(days) }),
  );
}

describe("formatShare", () => {
  it.each([
    [null, "0%"],
    [0, "0%"],
    [0.004, "under 1%"],
    [0.005, "1%"],
    [0.4347, "43%"],
    [1, "100%"],
  ])("formats %s as %s", (share, expected) => {
    expect(formatShare(share)).toBe(expected);
  });
});

describe("trialToPaid", () => {
  it("compares the period with the one before it, in points", () => {
    const rows = [...endedTrials(10, 10, 4), ...endedTrials(40, 4, 1)];
    expect(trialToPaid(rows, now, "30")).toEqual({
      ended: 10,
      subscribed: 4,
      rate: 0.4,
      comparison: { change: { direction: "up", label: "15 points" }, detail: "25% in the 30 days before" },
    });
  });

  it("says no change when the rounded rates match", () => {
    const rows = [...endedTrials(10, 3, 1), ...endedTrials(40, 3, 1)];
    expect(trialToPaid(rows, now, "30").comparison?.change).toEqual({
      direction: "flat",
      label: "No change",
    });
  });

  it("has no pill when no trial ended in the earlier window", () => {
    expect(trialToPaid(endedTrials(10, 2, 1), now, "90").comparison).toEqual({
      change: null,
      detail: "No trials ended in the 90 days before",
    });
  });

  it("has no rate or comparison when no trial ended in the period", () => {
    const result = trialToPaid([...endedTrials(40, 2, 1), row()], now, "30");
    expect(result).toEqual({ ended: 0, subscribed: 0, rate: null, comparison: null });
  });

  it("counts every ended trial for all time, with no comparison", () => {
    const rows = [...endedTrials(10, 2, 1), ...endedTrials(400, 2, 2), row()];
    expect(trialToPaid(rows, now, "all")).toEqual({
      ended: 4,
      subscribed: 3,
      rate: 0.75,
      comparison: null,
    });
  });

  it("puts a trial ending on the window edge in the earlier window", () => {
    const edge = endedTrials(30, 1, 1);
    expect(trialToPaid(edge, now, "30").ended).toBe(0);
    expect(trialToPaid([...edge, ...endedTrials(1, 1, 0)], now, "30").comparison?.detail).toBe(
      "100% in the 30 days before",
    );
  });

  it("counts a trial ending right now as ended", () => {
    expect(trialToPaid([row({ freeTrialEndsAt: now })], now, "30").ended).toBe(1);
  });

  it("leaves out lifetime-free and Sandbox accounts", () => {
    const rows = [
      row({ isLifetimeFree: true, freeTrialEndsAt: daysAgo(5) }),
      { ...subscriber("active", "APPLE"), appleEnvironment: "Sandbox", freeTrialEndsAt: daysAgo(5) },
    ];
    expect(trialToPaid(rows, now, "30").ended).toBe(0);
  });

  it("handles no rows", () => {
    expect(trialToPaid([], now, "all")).toEqual({ ended: 0, subscribed: 0, rate: null, comparison: null });
  });
});

describe("summarizeSubscribers", () => {
  it("splits everyone who subscribed by state, provider, and free month", () => {
    const rows = [
      subscriber("active"),
      subscriber("active", "APPLE"),
      { ...subscriber("active", "APPLE"), freeTrialEndsAt: daysAgo(5) },
      { ...subscriber("past_due"), freeTrialEndsAt: daysAgo(5) },
      { ...subscriber("canceled", "APPLE"), freeTrialEndsAt: daysAgo(50) },
      row(),
      row({ isLifetimeFree: true }),
    ];
    expect(summarizeSubscribers(rows, now)).toEqual({
      total: 5,
      paying: { total: 3, stripe: 1, apple: 2 },
      pastDue: { total: 1, stripe: 1, apple: 0 },
      canceled: 1,
      pastFreeMonth: 3,
      inFreeMonth: 2,
    });
  });

  it("counts a Stripe subscription still in its trial as a trial, not a subscriber", () => {
    expect(summarizeSubscribers([subscriber("trialing")], now).total).toBe(0);
  });

  it("handles no rows", () => {
    expect(summarizeSubscribers([], now)).toEqual({
      total: 0,
      paying: { total: 0, stripe: 0, apple: 0 },
      pastDue: { total: 0, stripe: 0, apple: 0 },
      canceled: 0,
      pastFreeMonth: 0,
      inFreeMonth: 0,
    });
  });
});

describe("providerTable", () => {
  it("gives each provider's share and estimated MRR", () => {
    expect(providerTable({ total: 4, stripe: 1, apple: 3 })).toEqual([
      { provider: "STRIPE", label: "Stripe", paying: 1, share: 0.25, mrrUsd: 3.99 },
      { provider: "APPLE", label: "App Store", paying: 3, share: 0.75, mrrUsd: 11.97 },
    ]);
  });

  it("has no shares with no payers", () => {
    expect(providerTable({ total: 0, stripe: 0, apple: 0 }).map((r) => r.share)).toEqual([null, null]);
  });
});

describe("accountsBySubscription", () => {
  it("puts every account in one row and adds up to the total", () => {
    const rows = [
      row({ freeTrialEndsAt: daysAgo(5) }),
      row({ freeTrialEndsAt: daysAgo(-3) }),
      row({ freeTrialEndsAt: daysAgo(-20) }),
      subscriber("active"),
      subscriber("canceled"),
      subscriber("past_due"),
      row({ isLifetimeFree: true }),
    ];
    const result = accountsBySubscription(rows, now);
    expect(result.total).toBe(7);
    expect(result.rows.map((r) => [r.label, r.count])).toEqual([
      ["Expired trial", 1],
      ["Free trial", 2],
      ["Paying", 1],
      ["Canceled", 1],
      ["Past due", 1],
      ["Lifetime free", 1],
    ]);
    expect(result.rows.reduce((sum, r) => sum + r.count, 0)).toBe(result.total);
    expect(result.rows[1].detail).toBe("1 end within 7 days");
  });

  it("shows Sandbox only when there is one", () => {
    const sandbox = { ...subscriber("active", "APPLE"), appleEnvironment: "Sandbox" };
    expect(accountsBySubscription([row()], now).rows.some((r) => r.state === "sandbox")).toBe(false);
    expect(accountsBySubscription([sandbox], now).rows.at(-1)).toMatchObject({
      label: "Apple test purchases",
      count: 1,
      share: 1,
    });
  });

  it("handles no rows", () => {
    const result = accountsBySubscription([], now);
    expect(result.total).toBe(0);
    expect(result.rows.every((r) => r.count === 0 && r.share === null)).toBe(true);
  });
});

const snap = (day: string, stripe: number, apple: number): MetricRow[] => [
  { day: new Date(`${day}T00:00:00Z`), metric: "paying_by_provider", dimension: "STRIPE", value: stripe },
  { day: new Date(`${day}T00:00:00Z`), metric: "paying_by_provider", dimension: "APPLE", value: apple },
];
const payersNow = { total: 6, stripe: 2, apple: 4 };

describe("payersOnDay", () => {
  it("reads that UTC day's payers, whatever the time of day asked", () => {
    expect(payersOnDay(snap("2026-11-21", 1, 3), new Date("2026-11-21T23:59:00Z"))).toEqual({
      total: 4,
      stripe: 1,
      apple: 3,
    });
  });

  it("is null for a day with no snapshot", () => {
    expect(payersOnDay(snap("2026-11-21", 1, 3), new Date("2026-11-22T00:00:00Z"))).toBeNull();
  });

  it("ignores other snapshot metrics", () => {
    const other = { day: new Date("2026-11-21T00:00:00Z"), metric: "accounts", dimension: "", value: 9 };
    expect(payersOnDay([other], new Date("2026-11-21T00:00:00Z"))).toBeNull();
  });
});

describe("comparePayers", () => {
  const history = [...snap("2026-11-21", 1, 3), ...snap("2026-09-22", 0, 0), ...snap("2026-12-01", 2, 2)];

  it("compares with the snapshot from the start of the period, in payers or dollars", () => {
    expect(comparePayers(payersNow, history, now, "30", "count")).toEqual({
      change: { direction: "up", label: "50%" },
      detail: "4 30 days ago",
    });
    expect(comparePayers(payersNow, history, now, "30", "usd").detail).toBe("$15.96 30 days ago");
  });

  it("has no pill when the earlier snapshot had no payers", () => {
    expect(comparePayers(payersNow, history, now, "90", "usd")).toEqual({
      change: null,
      detail: "$0.00 90 days ago",
    });
  });

  it("says when the snapshots start if that day has none", () => {
    expect(comparePayers(payersNow, snap("2026-12-18", 1, 1), now, "30", "count")).toEqual({
      change: { direction: "none", label: "No earlier data" },
      detail: "Snapshots start Dec 18, 2026",
    });
  });

  it("names the missing day when snapshots started earlier", () => {
    expect(comparePayers(payersNow, snap("2026-10-01", 1, 1), now, "30", "count")).toEqual({
      change: { direction: "none", label: "No earlier data" },
      detail: "No snapshot on Nov 21, 2026",
    });
  });

  it("says there are no snapshots yet", () => {
    expect(comparePayers(payersNow, [], now, "90", "usd").detail).toBe("No daily snapshots yet");
  });

  it("shows the provider split for all time", () => {
    expect(comparePayers(payersNow, history, now, "all", "usd")).toEqual({
      change: null,
      detail: "2 Stripe, 4 App Store",
    });
  });
});

/** Far enough after the history start that 90-day windows and the ones before them are covered. */
const longHistoryNow = new Date("2027-06-30T12:00:00Z");
const ago = (days: number) => new Date(longHistoryNow.getTime() - days * DAY);
function event(
  subscriptionId: string,
  days: number,
  toStatus: SubscriptionRow["status"],
  kind = "OTHER",
  applied = true,
): HistoryEvent {
  return { subscriptionId, kind, toStatus, occurredAt: ago(days), applied };
}

describe("payersKept", () => {
  it("follows drivers paying at the start of the period and compares in points", () => {
    const events = [
      // Paying 60 days ago: a, b, c, d. Still subscribed 30 days ago: a, b, c (75%).
      ...["a", "b", "c", "d"].map((id) => event(id, 70, "active", "PURCHASED")),
      event("d", 40, "canceled", "CANCELED"),
      // Paying 30 days ago: a, b, c, e. Now: a, b (past due counts as kept), not c or e.
      event("e", 35, "active", "PURCHASED"),
      event("b", 10, "past_due", "PAYMENT_FAILED"),
      event("c", 5, "canceled", "CANCELED"),
      event("e", 2, "canceled", "CANCELED"),
    ];
    expect(payersKept(events, longHistoryNow, "30")).toEqual({
      rate: 0.5,
      lines: ["2 of 4 haven\u2019t canceled", "75% in the 30 days before"],
      change: { direction: "down", label: "25 points" },
    });
  });

  it("counts a driver who canceled and resubscribed as kept", () => {
    const events = [
      event("a", 70, "active", "PURCHASED"),
      event("a", 20, "canceled", "CANCELED"),
      event("a", 10, "active", "PURCHASED"),
    ];
    expect(payersKept(events, longHistoryNow, "30").lines[0]).toBe("1 of 1 haven\u2019t canceled");
  });

  it("ignores events that were not applied", () => {
    const events = [
      event("a", 70, "active", "PURCHASED"),
      event("a", 5, "canceled", "CANCELED", false),
      event("z", 50, "active", "PAID", false),
    ];
    expect(payersKept(events, longHistoryNow, "30").rate).toBe(1);
  });

  it("has no pill when nobody was paying in the earlier window", () => {
    const events = [event("a", 50, "active", "PURCHASED")];
    expect(payersKept(events, longHistoryNow, "30")).toEqual({
      rate: 1,
      lines: ["1 of 1 haven\u2019t canceled", "No payers 30 days earlier"],
      change: null,
    });
  });

  it("shows None with no payers at the start of the period", () => {
    expect(payersKept([event("a", 10, "active")], longHistoryNow, "30")).toEqual({
      rate: null,
      lines: ["No payers 30 days ago"],
      change: null,
    });
  });

  it("says there is no earlier data before history starts", () => {
    // 30 days before is after the history start, 60 and 90 days before are not.
    const early = new Date("2027-02-01T12:00:00Z");
    const events = [{ ...event("a", 0, "active", "PURCHASED"), occurredAt: new Date("2026-12-20T00:00:00Z") }];
    expect(payersKept(events, early, "90")).toEqual({
      rate: null,
      lines: ["History starts Dec 18, 2026"],
      change: { direction: "none", label: "No earlier data" },
    });
    expect(payersKept(events, early, "30")).toEqual({
      rate: 1,
      lines: ["1 of 1 haven\u2019t canceled", "History starts Dec 18, 2026"],
      change: { direction: "none", label: "No earlier data" },
    });
  });

  it("covers today's real case, with only days of history", () => {
    expect(payersKept([], now, "30").change).toEqual({ direction: "none", label: "No earlier data" });
  });
});

describe("payersKeptAllTime", () => {
  it("counts paying and past due among everyone who subscribed", () => {
    const subscribers = summarizeSubscribers(
      [subscriber("active"), subscriber("past_due"), subscriber("canceled", "APPLE")],
      now,
    );
    expect(payersKeptAllTime(subscribers)).toEqual({
      rate: 2 / 3,
      lines: ["2 of 3 haven\u2019t canceled"],
      change: null,
    });
  });

  it("handles nobody having subscribed", () => {
    expect(payersKeptAllTime(summarizeSubscribers([], now)).rate).toBeNull();
  });
});

describe("renewalOff", () => {
  it("counts payers whose latest renewal change turned it off", () => {
    const events = [
      event("a", 30, "active", "PURCHASED"),
      event("a", 5, "active", "RENEWAL_OFF"),
      event("b", 30, "active", "PURCHASED"),
      event("b", 6, "active", "RENEWAL_OFF"),
      event("b", 2, "active", "RENEWAL_ON"),
      event("c", 30, "active", "PURCHASED"),
      event("c", 6, "active", "RENEWAL_OFF"),
      event("c", 1, "canceled", "CANCELED"),
      event("d", 30, "active", "PURCHASED"),
      event("d", 3, "active", "RENEWAL_OFF", false),
    ];
    expect(renewalOff(events, longHistoryNow)).toBe(1);
  });

  it("is zero with no events", () => {
    expect(renewalOff([], now)).toBe(0);
  });
});

describe("mrrByMonth", () => {
  const live = { total: 6, stripe: 2, apple: 4 };

  it("has no columns before the first snapshot", () => {
    expect(mrrByMonth([], live, now)).toEqual([]);
  });

  it("uses each month's last snapshot, and today's payers for the month in progress", () => {
    const snapshots = [...snap("2026-10-05", 9, 9), ...snap("2026-10-31", 1, 0), ...snap("2026-12-20", 9, 9)];
    expect(mrrByMonth(snapshots, live, now)).toEqual([
      { label: "Oct 2026", short: "Oct", values: { stripe: 3.99, apple: 0 }, partial: false },
      { label: "Nov 2026", short: "Nov", values: { stripe: 0, apple: 0 }, partial: false, missing: "No snapshot" },
      { label: "Dec 2026", short: "Dec", values: { stripe: 7.98, apple: 15.96 }, partial: true },
    ]);
  });

  it("starts in the first month of history with one live column", () => {
    const columns = mrrByMonth(snap("2026-12-18", 0, 0), live, now);
    expect(columns).toHaveLength(1);
    expect(columns[0]).toMatchObject({ label: "Dec 2026", partial: true, values: { stripe: 7.98, apple: 15.96 } });
  });

  it("rounds to cents", () => {
    const columns = mrrByMonth(snap("2026-11-30", 3, 0), { total: 0, stripe: 0, apple: 0 }, now);
    expect(columns[0].values.stripe).toBe(11.97);
  });

  it("keeps the last 12 months", () => {
    const columns = mrrByMonth(snap("2024-06-30", 1, 1), live, now);
    expect(columns).toHaveLength(12);
    expect(columns[0].label).toBe("Jan 2026");
  });

  it("ignores other snapshot metrics when finding the first month", () => {
    const other = { day: new Date("2026-01-01T00:00:00Z"), metric: "accounts_by_state", dimension: "paying", value: 3 };
    expect(mrrByMonth([other, ...snap("2026-12-18", 1, 1)], live, now)).toHaveLength(1);
  });
});

describe("gainedLostByMonth", () => {
  const counter = (month: string, metric: string, dimension: string, value: number): MetricRow => ({
    day: new Date(`${month}-01T00:00:00Z`),
    metric,
    dimension,
    value,
  });

  it("has no columns before the first counter", () => {
    expect(gainedLostByMonth([], now)).toEqual([]);
  });

  it("adds both providers and leaves quiet months at zero", () => {
    const counters = [
      counter("2026-10", "subscriptions_started", "STRIPE", 3),
      counter("2026-10", "subscriptions_started", "APPLE", 2),
      counter("2026-12", "subscriptions_ended", "APPLE", 4),
      counter("2026-12", "subscriptions_ended_by_reason", "driver_canceled", 4),
      counter("2026-12", "subscriptions_past_due", "STRIPE", 1),
    ];
    expect(gainedLostByMonth(counters, now).map((c) => [c.label, c.values, c.partial])).toEqual([
      ["Oct 2026", { subscribed: 5, canceled: 0 }, false],
      ["Nov 2026", { subscribed: 0, canceled: 0 }, false],
      ["Dec 2026", { subscribed: 0, canceled: 4 }, true],
    ]);
  });

  it("starts at the first month with a start or end, not another counter", () => {
    const counters = [
      counter("2026-09", "subscriptions_past_due", "STRIPE", 1),
      counter("2026-12", "subscriptions_started", "STRIPE", 1),
    ];
    expect(gainedLostByMonth(counters, now)).toHaveLength(1);
  });

  it("keeps the last 12 months and drops older counts", () => {
    const counters = [
      counter("2025-06", "subscriptions_started", "STRIPE", 9),
      counter("2026-01", "subscriptions_started", "STRIPE", 1),
    ];
    const columns = gainedLostByMonth(counters, now);
    expect(columns).toHaveLength(12);
    expect(columns[0].values.subscribed).toBe(1);
  });
});
