import { describe, expect, it } from "vitest";
import {
  needsAttention,
  newAccounts,
  retentionByMonth,
  signUpColumns,
  signUpsTag,
  trialToPaidStat,
  week4Retention,
  type AttentionCounts,
} from "./admin-overview";
import { retentionByCohort, type DriverHistory } from "./admin-retention";
import { trialToPaid } from "./admin-revenue";
import type { SubscriptionRow } from "./admin-subscriptions";

const now = new Date("2026-12-18T12:00:00Z");
const DAY = 86_400_000;
const daysAgo = (days: number) => new Date(now.getTime() - days * DAY);
const repeat = <T>(n: number, make: (i: number) => T) => Array.from({ length: n }, (_, i) => make(i));

describe("newAccounts", () => {
  it("says there are no accounts yet", () => {
    expect(newAccounts([], now, "30")).toEqual({
      tag: "Last 30 days",
      value: "0",
      comparison: { change: null, detail: "No accounts yet" },
    });
  });

  it("compares the period with the same length of time before it", () => {
    const signUps = [...repeat(15, () => daysAgo(5)), ...repeat(10, () => daysAgo(45)), daysAgo(200)];
    expect(newAccounts(signUps, now, "30")).toMatchObject({
      value: "15",
      comparison: { change: { direction: "up", label: "50%" }, detail: "10 in the 30 days before" },
    });
  });

  it("counts an account at exactly the window start in the period, not the one before", () => {
    const signUps = [daysAgo(30), daysAgo(31), daysAgo(200)];
    expect(newAccounts(signUps, now, "30")).toMatchObject({
      value: "1",
      comparison: { change: { direction: "flat", label: "No change" } },
    });
  });

  it("has no earlier data when the earlier window starts before the first account", () => {
    expect(newAccounts([daysAgo(40), daysAgo(3)], now, "30")).toMatchObject({
      value: "1",
      comparison: { change: { direction: "none", label: "No earlier data" }, detail: "First account on Nov 8, 2026" },
    });
  });

  it("shows no pill when the earlier window had no accounts", () => {
    expect(newAccounts([daysAgo(100), daysAgo(3)], now, "30")).toMatchObject({
      value: "1",
      comparison: { change: null, detail: "0 in the 30 days before" },
    });
  });

  it("counts every account for all time", () => {
    expect(newAccounts([daysAgo(3), new Date("2026-06-01T09:00:00Z")], now, "all")).toEqual({
      tag: "All time",
      value: "2",
      comparison: { change: null, detail: "Since launch on Jun 1, 2026" },
    });
  });
});

/** A driver who signed up then, returning in week 4 or not. */
function driver(signedUpAt: string | Date, returned: boolean): DriverHistory {
  const start = new Date(signedUpAt);
  return { signedUpAt: start, shiftsLoggedAt: returned ? [new Date(start.getTime() + 30 * DAY)] : [] };
}
const cohort = (month: string, total: number, returned: number) =>
  repeat(total, (i) => driver(`${month}-02T00:00:00Z`, i < returned));

describe("week4Retention", () => {
  const drivers = [
    ...cohort("2026-08", 10, 4),
    ...cohort("2026-10", 10, 5),
    ...cohort("2026-11", 4, 3),
    driver("2026-11-20T00:00:00Z", false),
    ...cohort("2026-12", 3, 0),
  ];

  it("takes the newest month with an account old enough, marked so far while it fills", () => {
    expect(week4Retention(drivers, now, "30")).toEqual({
      tag: "November sign-ups so far",
      value: "75%",
      comparison: { change: { direction: "up", label: "25 points" }, detail: "3 of 4 old enough to count" },
      note: "50% for October sign-ups",
    });
  });

  it("compares with the cohort three months earlier for 90 days", () => {
    expect(week4Retention(drivers, now, "90")).toMatchObject({
      comparison: { change: { direction: "up", label: "35 points" } },
      note: "40% for August sign-ups",
    });
  });

  it("drops so far once every account in the month is old enough", () => {
    const later = new Date("2026-12-25T00:00:00Z");
    expect(week4Retention(drivers, later, "30").tag).toBe("November sign-ups");
  });

  it("shows no pill when the earlier month had no sign-ups", () => {
    expect(week4Retention(cohort("2026-10", 4, 1), now, "30")).toMatchObject({
      tag: "October sign-ups",
      comparison: { change: null },
      note: "No sign-ups in September",
    });
  });

  it("pools every account old enough for all time", () => {
    expect(week4Retention(drivers, now, "all")).toEqual({
      tag: "All sign-ups old enough",
      value: "50%",
      comparison: { change: null, detail: "12 of 24 accounts" },
    });
  });

  it("matches the Drivers heat table for the same month", () => {
    const november = retentionByCohort(drivers, now).find((row) => row.month === "2026-11")!;
    const cell = november.weeks.find((week) => week.week === 4)!;
    expect(week4Retention(drivers, now, "30").comparison.detail).toBe(
      `${cell.retained} of ${cell.eligible} old enough to count`,
    );
  });

  it("is too early when no account is 35 days old", () => {
    const young = [driver(daysAgo(20), true), driver(daysAgo(34), false)];
    expect(week4Retention(young, now, "30")).toEqual({
      tag: "November sign-ups",
      value: null,
      emptyLabel: "Too early",
      comparison: { change: null, detail: "First result on Dec 19, 2026" },
    });
  });

  it("has no data without accounts", () => {
    expect(week4Retention([], now, "90")).toEqual({
      tag: "Last 90 days",
      value: null,
      comparison: { change: null, detail: "No accounts yet" },
    });
  });
});

describe("needsAttention", () => {
  const counts: AttentionCounts = {
    pastDue: { total: 24, stripe: 10, apple: 14 },
    trialsEndingSoon: 141,
    neverEnded: 17,
    neverSaved: 9,
    neverLogged: 744,
    accounts: 2480,
  };

  it("lists each item in order, linking to its card with the period", () => {
    expect(needsAttention(counts, "90")).toEqual([
      { key: "pastDue", count: 24, title: "24 payments past due", detail: "10 Stripe, 14 App Store", href: "/admin/revenue?period=90#past-due", warn: true },
      { key: "trials", count: 141, title: "141 trials end within 7 days", detail: "In their free month", href: "/admin/revenue?period=90#trials", warn: false },
      { key: "unfinished", count: 26, title: "26 unfinished shifts", detail: "17 never ended, 9 never saved", href: "/admin/usage?period=90#unfinished", warn: false },
      { key: "neverLogged", count: 744, title: "744 accounts never logged a shift", detail: "30% of all accounts", href: "/admin/drivers#never-logged", warn: false },
    ]);
  });

  it("uses singular wording and leaves the default period out of links", () => {
    const one = needsAttention(
      { pastDue: { total: 1, stripe: 1, apple: 0 }, trialsEndingSoon: 1, neverEnded: 0, neverSaved: 1, neverLogged: 1, accounts: 400 },
      "30",
    );
    expect(one.map((item) => item.title)).toEqual([
      "1 payment past due",
      "1 trial ends within 7 days",
      "1 unfinished shift",
      "1 account never logged a shift",
    ]);
    expect(one[0].href).toBe("/admin/revenue#past-due");
    expect(one[3].detail).toBe("under 1% of all accounts");
  });

  it("leaves out items with nothing to count", () => {
    const quiet = { ...counts, pastDue: { total: 0, stripe: 0, apple: 0 }, neverEnded: 0, neverSaved: 0 };
    expect(needsAttention(quiet, "30").map((item) => item.key)).toEqual(["trials", "neverLogged"]);
  });

  it("is empty when nothing needs attention", () => {
    const none = { ...counts, pastDue: { total: 0, stripe: 0, apple: 0 }, trialsEndingSoon: 0, neverEnded: 0, neverSaved: 0, neverLogged: 0 };
    expect(needsAttention(none, "all")).toEqual([]);
  });
});

/** Signed up then, logging a first shift `firstShiftAfterMs` later, or never. */
function signUp(at: string | Date, firstShiftAfterMs?: number): DriverHistory {
  const start = new Date(at);
  return {
    signedUpAt: start,
    shiftsLoggedAt: firstShiftAfterMs === undefined ? [] : [new Date(start.getTime() + firstShiftAfterMs)],
  };
}

describe("signUpColumns", () => {
  // 2026-12-18 is a Friday; its week starts Monday Dec 14.
  it("has no columns without accounts", () => {
    expect(signUpColumns([], now, "30")).toEqual([]);
  });

  it("shows 5 weeks for 30 days and 13 for 90, the current one partial", () => {
    const weeks = signUpColumns([signUp("2026-12-01T00:00:00Z")], now, "30");
    expect(weeks.map((c) => c.short)).toEqual(["Nov 16", "Nov 23", "Nov 30", "Dec 7", "Dec 14"]);
    expect(weeks.map((c) => c.partial)).toEqual([false, false, false, false, true]);
    expect(weeks[0].label).toBe("Week of Nov 16");
    expect(signUpColumns([signUp("2026-12-01T00:00:00Z")], now, "90")).toHaveLength(13);
  });

  it("puts a sign-up at Monday 00:00 in that week", () => {
    const weeks = signUpColumns([signUp("2026-11-30T00:00:00Z"), signUp("2026-11-29T23:59:59.999Z")], now, "30");
    expect(weeks[1].values.signUps).toBe(1);
    expect(weeks[2].values.signUps).toBe(1);
  });

  it("counts a first shift logged at exactly 7 days, not one a moment later", () => {
    const weeks = signUpColumns(
      [signUp("2026-11-16T10:00:00Z", 7 * DAY), signUp("2026-11-17T10:00:00Z", 7 * DAY + 1), signUp("2026-11-18T10:00:00Z")],
      now,
      "30",
    );
    expect(weeks[0]).toMatchObject({ values: { signUps: 3, firstShift: 1 }, text: { share: "33%" } });
    expect(weeks[0].pending).toBeUndefined();
  });

  it("is pending until the week's newest account is 7 days old", () => {
    const edge = new Date("2026-12-14T00:00:00Z"); // end of the week of Dec 7 plus 7 days is Dec 21
    const dec7 = (at: Date) =>
      signUpColumns([signUp("2026-12-08T00:00:00Z", DAY)], at, "30").find((c) => c.short === "Dec 7");
    expect(dec7(new Date(edge.getTime() + 7 * DAY))).toMatchObject({ values: { firstShift: 1 } });
    expect(dec7(new Date(edge.getTime() + 7 * DAY - 1))).toMatchObject({
      values: { signUps: 1, firstShift: 0 },
      pending: ["firstShift"],
      text: { share: "Too early" },
    });
  });

  it("shows a dash for the share of a week with no sign-ups", () => {
    expect(signUpColumns([signUp("2026-12-01T00:00:00Z")], now, "30")[0].text).toEqual({ share: "-" });
  });

  it("goes by UTC month for all time, from the first account", () => {
    const months = signUpColumns(
      [signUp("2026-10-31T23:59:59.999Z", DAY), signUp("2026-11-01T00:00:00Z"), signUp("2026-12-02T00:00:00Z")],
      now,
      "all",
    );
    expect(months.map((c) => [c.label, c.values.signUps, c.values.firstShift])).toEqual([
      ["Oct 2026", 1, 1],
      ["Nov 2026", 1, 0],
      ["Dec 2026", 1, 0],
    ]);
    expect(months[2]).toMatchObject({ partial: true, pending: ["firstShift"] });
    expect(months[1].pending).toBeUndefined();
  });

  it("keeps the last 12 months", () => {
    const old = [signUp("2025-03-05T00:00:00Z"), signUp("2026-12-01T00:00:00Z")];
    const months = signUpColumns(old, now, "all");
    expect(months).toHaveLength(12);
    expect(months[0].label).toBe("Jan 2026");
  });
});

describe("signUpsTag", () => {
  it.each([
    ["30", "By week, last 5 weeks"],
    ["90", "By week, last 13 weeks"],
  ] as const)("names the weeks for %s days", (period, tag) => {
    expect(signUpsTag([], now, period)).toBe(tag);
  });

  it("names the first month, or the cap once it is reached", () => {
    expect(signUpsTag([signUp("2026-01-05T00:00:00Z")], now, "all")).toBe("By month since January");
    expect(signUpsTag([signUp("2025-12-31T23:59:59Z")], now, "all")).toBe("By month, last 12 months");
  });
});

describe("retentionByMonth", () => {
  it("is empty until an account is old enough", () => {
    expect(retentionByMonth([], now)).toEqual({ columns: [], tooNew: null });
    expect(retentionByMonth([driver(daysAgo(10), true)], now)).toEqual({ columns: [], tooNew: null });
  });

  it("gives each month's rate and accounts, leaving out the months too new to measure", () => {
    const drivers = [
      ...cohort("2026-08", 4, 1),
      ...cohort("2026-10", 4, 2),
      ...cohort("2026-11", 2, 2),
      driver("2026-11-25T00:00:00Z", false),
      ...cohort("2026-12", 3, 0),
    ];
    const { columns, tooNew } = retentionByMonth(drivers, now);
    expect(columns.map((c) => [c.label, c.values.retained, c.text?.accounts, c.partial, c.missing])).toEqual([
      ["Aug 2026 sign-ups", 0.25, "1 of 4", false, undefined],
      ["Sep 2026 sign-ups", 0, undefined, false, "No sign-ups"],
      ["Oct 2026 sign-ups", 0.5, "2 of 4", false, undefined],
      ["Nov 2026 sign-ups", 1, "2 of 2", true, undefined],
    ]);
    expect(columns[0].short).toBe("Aug");
    expect(tooNew).toBe("December");
  });

  it("names no month when the newest is measured", () => {
    expect(retentionByMonth(cohort("2026-10", 2, 1), now).tooNew).toBeNull();
  });
});

describe("trialToPaidStat", () => {
  const trial = (endsDaysAgo: number, provider: SubscriptionRow["provider"] = null): SubscriptionRow => ({
    status: provider ? "active" : "trialing",
    provider,
    appleEnvironment: null,
    freeTrialEndsAt: daysAgo(endsDaysAgo),
    isLifetimeFree: false,
  });
  const rows = [
    ...repeat(3, () => trial(10, "STRIPE")),
    ...repeat(7, () => trial(10)),
    ...repeat(1, () => trial(40, "APPLE")),
    ...repeat(3, () => trial(40)),
  ];

  it("shows the share with the earlier window in one line", () => {
    expect(trialToPaidStat(rows, now, "30")).toEqual({
      value: "30%",
      comparison: { change: { direction: "up", label: "5 points" }, detail: "3 of 10 subscribed, 25% in the 30 days before" },
    });
  });

  it("matches the Revenue gauge for every period", () => {
    for (const period of ["30", "90", "all"] as const) {
      const gauge = trialToPaid(rows, now, period);
      expect(trialToPaidStat(rows, now, period).value).toBe(`${Math.round(gauge.rate! * 100)}%`);
    }
  });

  it("shows only the counts for all time", () => {
    expect(trialToPaidStat(rows, now, "all").comparison).toEqual({ change: null, detail: "4 of 14 subscribed" });
  });

  it("keeps the counts when no trial ended in the window before", () => {
    expect(trialToPaidStat([trial(10, "STRIPE"), trial(10)], now, "30").comparison).toEqual({
      change: null,
      detail: "1 of 2 subscribed, no trials ended in the 30 days before",
    });
  });

  it("says None when no trial ended in the period", () => {
    expect(trialToPaidStat([trial(40)], now, "30")).toEqual({
      value: null,
      emptyLabel: "None",
      comparison: { change: null, detail: "No trials ended in the last 30 days" },
    });
  });

  it("names the first trial end before any trial has ended", () => {
    expect(trialToPaidStat([trial(-12), trial(-5)], now, "30")).toEqual({
      value: null,
      comparison: { change: null, detail: "First trial ends Dec 23, 2026" },
    });
    expect(trialToPaidStat([], now, "all").comparison.detail).toBe("No trials yet");
  });
});
