import { describe, expect, it } from "vitest";
import {
  estimateCostUsd,
  formatCost,
  formatSeconds,
  odometerOutcome,
  screenshotOutcome,
  summarizeAiUse,
  type AiCallRow,
} from "@/lib/ai-usage";
import type { ExtractedShiftFields } from "@/lib/extract-parser";

const NOTHING_READ: ExtractedShiftFields = {
  date: null,
  platform: null,
  startTime: null,
  endTime: null,
  amountEarned: null,
  tripsCompleted: null,
  endOdometer: null,
};

describe("estimateCostUsd", () => {
  const million = { promptTokens: 1_000_000, cachedTokens: 0, cacheWriteTokens: 0, completionTokens: 0 };

  it("prices input and output tokens", () => {
    expect(estimateCostUsd("gpt-6-luna", million)).toBe(0.1);
    expect(estimateCostUsd("gpt-6-luna", { ...million, completionTokens: 1_000_000 })).toBe(0.6);
  });

  it("charges cached tokens at the lower rate without counting them twice", () => {
    expect(estimateCostUsd("gpt-6-luna", { ...million, cachedTokens: 400_000 })).toBe(0.064);
  });

  it("charges cache writes at the higher rate without counting them twice", () => {
    expect(estimateCostUsd("gpt-6-luna", { ...million, cacheWriteTokens: 400_000 })).toBe(0.11);
  });

  it("rounds to a millionth of a dollar", () => {
    const usage = { promptTokens: 25_501, cachedTokens: 0, cacheWriteTokens: 0, completionTokens: 20 };
    expect(estimateCostUsd("gpt-6-luna", usage)).toBe(0.00256);
  });

  it("is null for missing usage or an unknown model", () => {
    expect(estimateCostUsd("gpt-6-luna", null)).toBeNull();
    expect(estimateCostUsd("some-new-model", million)).toBeNull();
  });
});

describe("screenshotOutcome", () => {
  it.each([
    ["PARSE_FAILED", null],
    ["UNREADABLE", NOTHING_READ],
    ["LOW_CONFIDENCE", { ...NOTHING_READ, date: "2026-12-01" }],
    ["LOW_CONFIDENCE", { ...NOTHING_READ, amountEarned: 42.5 }],
    ["LOW_CONFIDENCE", { ...NOTHING_READ, tripsCompleted: 6 }],
    ["OK", { ...NOTHING_READ, amountEarned: 42.5, tripsCompleted: 6 }],
    ["OK", { ...NOTHING_READ, amountEarned: 0, tripsCompleted: 0 }],
  ])("%s for %j", (outcome, fields) => {
    expect(screenshotOutcome(fields)).toBe(outcome);
  });
});

describe("odometerOutcome", () => {
  it.each([
    ["PARSE_FAILED", false, null],
    ["UNREADABLE", true, null],
    ["IMPLAUSIBLE", true, { valid: false, confidence: "low" as const }],
    ["LOW_CONFIDENCE", true, { valid: true, confidence: "low" as const }],
    ["OK", true, { valid: true, confidence: "high" as const }],
  ])("%s when JSON is %s and the check is %j", (outcome, isJson, check) => {
    expect(odometerOutcome(isJson, check)).toBe(outcome);
  });
});

describe("summarizeAiUse", () => {
  const row = (overrides: Partial<AiCallRow> = {}): AiCallRow => ({
    day: new Date("2026-12-10T00:00:00Z"),
    kind: "ODOMETER",
    outcome: "OK",
    costUsd: 0.002,
    durationMs: 1000,
    isInternal: false,
    ...overrides,
  });

  it("has no rates, times, or costs without any requests", () => {
    const use = summarizeAiUse([]);
    expect(use).toMatchObject({ costUsd: null, internalCostUsd: null, firstDay: null, withoutCost: 0 });
    expect(use.byKind.ODOMETER).toEqual({
      requests: 0,
      worked: null,
      needsChecking: null,
      notUsable: null,
      openAiFailed: null,
      medianMs: null,
      p95Ms: null,
      costPerRequest: null,
    });
  });

  it("groups every outcome into one of four rates, by kind", () => {
    const { byKind } = summarizeAiUse([
      row(),
      row(),
      row({ outcome: "LOW_CONFIDENCE" }),
      row({ outcome: "UNREADABLE" }),
      row({ outcome: "IMPLAUSIBLE" }),
      row({ outcome: "PARSE_FAILED" }),
      row({ outcome: "UPSTREAM_ERROR", costUsd: null }),
      row({ outcome: "UPSTREAM_ERROR", costUsd: null }),
      row({ kind: "INSIGHT" }),
    ]);
    expect(byKind.ODOMETER).toMatchObject({
      requests: 8,
      worked: 0.25,
      needsChecking: 0.125,
      notUsable: 0.375,
      openAiFailed: 0.25,
    });
    expect(byKind.INSIGHT).toMatchObject({ requests: 1, worked: 1 });
    expect(byKind.SCREENSHOT.requests).toBe(0);
  });

  it("measures time from answered requests only", () => {
    const answered = Array.from({ length: 20 }, (_, i) => row({ durationMs: (20 - i) * 100 }));
    const { byKind } = summarizeAiUse([
      ...answered,
      row({ outcome: "UPSTREAM_ERROR", durationMs: 60_000 }),
    ]);
    expect(byKind.ODOMETER).toMatchObject({ medianMs: 1000, p95Ms: 1900 });
  });

  it("averages cost over requests that have one, and counts answered ones that don't", () => {
    const use = summarizeAiUse([
      row({ costUsd: 0.002 }),
      row({ costUsd: 0.004 }),
      row({ costUsd: null }),
      row({ costUsd: null, outcome: "UPSTREAM_ERROR" }),
    ]);
    expect(use.costUsd).toBeCloseTo(0.006);
    expect(use.byKind.ODOMETER.costPerRequest).toBeCloseTo(0.003);
    expect(use.withoutCost).toBe(1);
  });

  it("keeps internal accounts out of everything but their own cost", () => {
    const use = summarizeAiUse([
      row({ day: new Date("2026-12-12T00:00:00Z") }),
      row({ isInternal: true, costUsd: 0.5, outcome: "UNREADABLE" }),
    ]);
    expect(use).toMatchObject({
      costUsd: 0.002,
      internalCostUsd: 0.5,
      firstDay: new Date("2026-12-12T00:00:00Z"),
    });
    expect(use.byKind.ODOMETER).toMatchObject({ requests: 1, worked: 1 });
  });
});

describe("formatting", () => {
  it.each([
    [null, "No data yet"],
    [0.00215, "$0.0022"],
    [0.9999, "$0.9999"],
    [12.345, "$12.35"],
  ])("shows a cost of %j as %s", (usd, text) => {
    expect(formatCost(usd)).toBe(text);
  });

  it.each([
    [null, "No data yet"],
    [2339, "2.3 s"],
  ])("shows %j ms as %s", (ms, text) => {
    expect(formatSeconds(ms)).toBe(text);
  });
});
