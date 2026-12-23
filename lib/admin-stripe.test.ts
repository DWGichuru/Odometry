import { describe, expect, it } from "vitest";
import {
  formatStripeMoney,
  hasStripePayments,
  stripeCheckoutAbandonment,
  stripeMonthlyRows,
  stripeMrr,
  stripePayers,
  stripeSyncState,
  type StripeSync,
} from "@/lib/admin-stripe";
import type { MetricRow } from "@/lib/admin-revenue";

const NOW = new Date("2026-12-23T12:00:00Z");

function row(day: string, metric: string, dimension: string, value: number): MetricRow {
  return { day: new Date(`${day}T00:00:00Z`), metric, dimension, value };
}

describe("stripeSyncState", () => {
  const sync: StripeSync = {
    lastAttemptAt: NOW,
    lastSuccessAt: NOW,
    lastError: null,
  };
  const hour = 60 * 60 * 1000;

  it("is not connected with no key and no sync", () => {
    expect(
      stripeSyncState({ hasKey: false, sync: null, hasPayments: false, now: NOW }),
    ).toBe("not_connected");
  });

  it("is waiting with a key and no sync", () => {
    expect(
      stripeSyncState({ hasKey: true, sync: null, hasPayments: false, now: NOW }),
    ).toBe("waiting");
  });

  it("is failed when attempted and never succeeded", () => {
    expect(
      stripeSyncState({
        hasKey: true,
        sync: { ...sync, lastSuccessAt: null, lastError: "StripeAPIError 500" },
        hasPayments: false,
        now: NOW,
      }),
    ).toBe("failed");
  });

  it("is empty when synced with no money rows", () => {
    expect(
      stripeSyncState({ hasKey: true, sync, hasPayments: false, now: NOW }),
    ).toBe("empty");
  });

  it("is up to date within 48 hours", () => {
    expect(
      stripeSyncState({
        hasKey: true,
        sync: { ...sync, lastSuccessAt: new Date(NOW.getTime() - 47 * hour) },
        hasPayments: true,
        now: NOW,
      }),
    ).toBe("up_to_date");
  });

  it("is out of date over 48 hours", () => {
    expect(
      stripeSyncState({
        hasKey: true,
        sync: { ...sync, lastSuccessAt: new Date(NOW.getTime() - 49 * hour), lastError: "StripeAPIError 502" },
        hasPayments: true,
        now: NOW,
      }),
    ).toBe("out_of_date");
  });

  it("becomes out of date when the key is removed but figures remain", () => {
    expect(
      stripeSyncState({ hasKey: false, sync, hasPayments: true, now: NOW }),
    ).toBe("out_of_date");
  });
});

describe("stripeMonthlyRows", () => {
  it("caps the range at 12 months, newest first", () => {
    const rows = [
      row("2025-01-15", "stripe_charges", "USD", 1),
      row("2025-12-15", "stripe_charges", "USD", 2),
      row("2026-01-15", "stripe_charges", "USD", 3),
      row("2026-12-15", "stripe_charges", "USD", 4),
    ];
    const months = stripeMonthlyRows(rows, NOW);
    expect(months).toHaveLength(12);
    expect(months[0]).toMatchObject({ key: "2026-12", label: "Dec 2026", partial: true, charges: 4 });
    expect(months[11]).toMatchObject({ key: "2026-01", partial: false, charges: 3 });
    expect(months.some((m) => m.key === "2025-12")).toBe(false);
  });

  it("starts at a currency's first payment", () => {
    const months = stripeMonthlyRows([row("2026-10-15", "stripe_charges", "USD", 5)], NOW);
    expect(months.map((m) => m.key)).toEqual(["2026-12", "2026-11", "2026-10"]);
  });

  it("keeps a month with no payments as a zero row", () => {
    const months = stripeMonthlyRows(
      [
        row("2026-10-15", "stripe_charges", "USD", 5),
        row("2026-12-15", "stripe_charges", "USD", 5),
      ],
      NOW,
    );
    expect(months.find((m) => m.key === "2026-11")).toMatchObject({
      charges: 0,
      net: 0,
    });
  });

  it("keeps two currencies apart and sorts newest month first", () => {
    const months = stripeMonthlyRows(
      [
        row("2026-12-15", "stripe_charges", "USD", 4),
        row("2026-12-15", "stripe_charges", "CAD", 5),
        row("2026-11-15", "stripe_charges", "USD", 1),
      ],
      NOW,
    );
    expect(months.map((m) => `${m.key} ${m.currency}`)).toEqual([
      "2026-12 CAD",
      "2026-12 USD",
      "2026-11 USD",
    ]);
    expect(months.find((m) => m.key === "2026-12" && m.currency === "CAD")?.charges).toBe(5);
    expect(months.find((m) => m.key === "2026-12" && m.currency === "USD")?.charges).toBe(4);
  });

  it("ignores non-money metrics", () => {
    const months = stripeMonthlyRows(
      [
        row("2026-12-15", "stripe_mrr", "USD", 9),
        row("2026-12-15", "stripe_checkouts", "complete", 1),
      ],
      NOW,
    );
    expect(months).toEqual([]);
  });

  it("hasStripePayments detects money rows only", () => {
    expect(hasStripePayments([row("2026-12-15", "stripe_mrr", "USD", 9)])).toBe(false);
    expect(hasStripePayments([row("2026-12-15", "stripe_charges", "USD", 9)])).toBe(true);
  });
});

describe("stripeMrr and stripePayers", () => {
  it("reads MRR per currency for the latest snapshot day", () => {
    const rows = [
      row("2026-12-22", "stripe_mrr", "USD", 1),
      row("2026-12-23", "stripe_mrr", "USD", 3.99),
      row("2026-12-23", "stripe_mrr", "CAD", 5.5),
      row("2026-12-23", "stripe_payers", "", 2),
    ];
    expect(stripeMrr(rows)).toEqual({
      byCurrency: { USD: 3.99, CAD: 5.5 },
      snapshotDay: new Date("2026-12-23T00:00:00Z"),
    });
    expect(stripePayers(rows)).toBe(2);
  });

  it("returns an empty snapshot and null payers when nothing was saved", () => {
    expect(stripeMrr([])).toEqual({ byCurrency: {}, snapshotDay: null });
    expect(stripePayers([])).toBeNull();
  });

  it("keeps a saved zero payer count", () => {
    expect(stripePayers([row("2026-12-23", "stripe_payers", "", 0)])).toBe(0);
  });
});

describe("stripeCheckoutAbandonment", () => {
  const rows = [
    row("2026-12-13", "stripe_checkouts", "complete", 3),
    row("2026-12-13", "stripe_checkouts", "expired", 1),
    row("2026-10-24", "stripe_checkouts", "complete", 2),
    row("2026-10-24", "stripe_checkouts", "expired", 2),
    row("2026-09-14", "stripe_checkouts", "complete", 1),
    row("2026-09-14", "stripe_checkouts", "expired", 1),
  ];

  it("counts only checkouts in the period", () => {
    expect(stripeCheckoutAbandonment(rows, NOW, "30")).toEqual({
      rate: 0.25,
      complete: 3,
      expired: 1,
      total: 4,
    });
    expect(stripeCheckoutAbandonment(rows, NOW, "90")).toEqual({
      rate: 0.375,
      complete: 5,
      expired: 3,
      total: 8,
    });
    expect(stripeCheckoutAbandonment(rows, NOW, "all")).toEqual({
      rate: 0.4,
      complete: 6,
      expired: 4,
      total: 10,
    });
  });

  it("returns null rate when there are no checkouts", () => {
    expect(stripeCheckoutAbandonment([], NOW, "30")).toEqual({
      rate: null,
      complete: 0,
      expired: 0,
      total: 0,
    });
  });

  it("returns zero when every checkout completed and one when all expired", () => {
    expect(
      stripeCheckoutAbandonment([row("2026-12-13", "stripe_checkouts", "complete", 5)], NOW, "30")
        .rate,
    ).toBe(0);
    expect(
      stripeCheckoutAbandonment([row("2026-12-13", "stripe_checkouts", "expired", 5)], NOW, "30")
        .rate,
    ).toBe(1);
  });

  it("ignores other metrics and dimensions", () => {
    const result = stripeCheckoutAbandonment(
      [
        row("2026-12-13", "stripe_checkouts", "open", 5),
        row("2026-12-13", "stripe_charges", "USD", 10),
      ],
      NOW,
      "30",
    );
    expect(result.total).toBe(0);
  });
});

describe("formatStripeMoney", () => {
  it("shows USD with $ and others with their own symbol", () => {
    expect(formatStripeMoney(3.99, "USD")).toBe("$3.99");
    expect(formatStripeMoney(5.5, "CAD")).toBe("CA$5.50");
    expect(formatStripeMoney(99, "EUR")).toBe("€99.00");
    expect(formatStripeMoney(99, "GBP")).toBe("£99.00");
  });

  it("formats negative fees", () => {
    expect(formatStripeMoney(-0.5, "USD")).toBe("-$0.50");
  });

  it("handles a zero-decimal currency", () => {
    expect(formatStripeMoney(500, "JPY")).toBe("¥500");
  });
});
