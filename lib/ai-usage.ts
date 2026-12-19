import type { AiCallKind, AiCallOutcome } from "@/generated/prisma/client";
import type { ExtractedShiftFields } from "@/lib/extract-parser";

export interface AiUsage {
  promptTokens: number;
  /** Part of `promptTokens`, not on top of it. */
  cachedTokens: number;
  /** Also part of `promptTokens`. */
  cacheWriteTokens: number;
  completionTokens: number;
}

/**
 * US dollars per million tokens, checked 2026-12-19:
 * https://developers.openai.com/api/docs/pricing
 */
const PRICES: Record<
  string,
  { input: number; cachedInput: number; cacheWrite: number; output: number }
> = {
  "gpt-6-luna": { input: 0.1, cachedInput: 0.01, cacheWrite: 0.125, output: 0.5 },
};

/** Null when the cost can't be estimated, so it is never mistaken for a free request. */
export function estimateCostUsd(model: string, usage: AiUsage | null): number | null {
  const price = PRICES[model];
  if (!price || !usage) return null;

  const micros =
    (usage.promptTokens - usage.cachedTokens - usage.cacheWriteTokens) * price.input +
    usage.cachedTokens * price.cachedInput +
    usage.cacheWriteTokens * price.cacheWrite +
    usage.completionTokens * price.output;
  return Math.round(micros) / 1_000_000;
}

/** Pass null when the response wasn't a JSON object. */
export function screenshotOutcome(fields: ExtractedShiftFields | null): AiCallOutcome {
  if (!fields) return "PARSE_FAILED";
  if (Object.values(fields).every((value) => value === null)) return "UNREADABLE";
  return fields.amountEarned === null || fields.tripsCompleted === null ? "LOW_CONFIDENCE" : "OK";
}

/** Takes the plausibility check's result, or null when no reading was returned. */
export function odometerOutcome(
  isJson: boolean,
  check: { valid: boolean; confidence: "high" | "low" } | null,
): AiCallOutcome {
  if (!isJson) return "PARSE_FAILED";
  if (!check) return "UNREADABLE";
  if (!check.valid) return "IMPLAUSIBLE";
  return check.confidence === "high" ? "OK" : "LOW_CONFIDENCE";
}

export interface AiCallRow {
  day: Date;
  kind: AiCallKind;
  outcome: AiCallOutcome;
  costUsd: number | null;
  durationMs: number;
  isInternal: boolean;
}

/** Rates, times, and costs are null when there is nothing to measure. */
export interface AiKindUse {
  requests: number;
  worked: number | null;
  needsChecking: number | null;
  notUsable: number | null;
  openAiFailed: number | null;
  medianMs: number | null;
  p95Ms: number | null;
  costPerRequest: number | null;
}

export interface AiUse {
  byKind: Record<AiCallKind, AiKindUse>;
  costUsd: number | null;
  internalCostUsd: number | null;
  firstDay: Date | null;
  /** Answered requests left out of the costs. */
  withoutCost: number;
}

/** Nearest-rank percentile, so the result is always a time that really happened. */
function percentile(values: number[], share: number): number | null {
  if (values.length === 0) return null;
  const sorted = values.toSorted((a, b) => a - b);
  return sorted[Math.ceil(share * sorted.length) - 1];
}

function totalCost(rows: AiCallRow[]): number | null {
  const costs = rows.flatMap((row) => row.costUsd ?? []);
  return costs.length > 0 ? costs.reduce((sum, cost) => sum + cost, 0) : null;
}

function summarizeKind(rows: AiCallRow[]): AiKindUse {
  const rate = (...outcomes: AiCallOutcome[]) =>
    rows.length > 0 ? rows.filter((r) => outcomes.includes(r.outcome)).length / rows.length : null;
  const times = rows.filter((r) => r.outcome !== "UPSTREAM_ERROR").map((r) => r.durationMs);
  const cost = totalCost(rows);

  return {
    requests: rows.length,
    worked: rate("OK"),
    needsChecking: rate("LOW_CONFIDENCE"),
    notUsable: rate("UNREADABLE", "IMPLAUSIBLE", "PARSE_FAILED"),
    openAiFailed: rate("UPSTREAM_ERROR"),
    medianMs: percentile(times, 0.5),
    p95Ms: percentile(times, 0.95),
    costPerRequest: cost === null ? null : cost / rows.filter((r) => r.costUsd !== null).length,
  };
}

/** Internal accounts count only toward `internalCostUsd`. */
export function summarizeAiUse(rows: AiCallRow[]): AiUse {
  const drivers = rows.filter((row) => !row.isInternal);
  const ofKind = (kind: AiCallKind) => summarizeKind(drivers.filter((row) => row.kind === kind));

  return {
    byKind: {
      ODOMETER: ofKind("ODOMETER"),
      SCREENSHOT: ofKind("SCREENSHOT"),
      INSIGHT: ofKind("INSIGHT"),
    },
    costUsd: totalCost(drivers),
    internalCostUsd: totalCost(rows.filter((row) => row.isInternal)),
    firstDay:
      drivers.length > 0 ? new Date(Math.min(...drivers.map((row) => row.day.getTime()))) : null,
    withoutCost: drivers.filter((r) => r.costUsd === null && r.outcome !== "UPSTREAM_ERROR").length,
  };
}

/** Shows four decimals under a dollar, because one request can cost less than a cent. */
export function formatCost(usd: number | null): string {
  if (usd === null) return "No data yet";
  return `$${usd.toFixed(usd < 1 ? 4 : 2)}`;
}

export function formatSeconds(ms: number | null): string {
  return ms === null ? "No data yet" : `${(ms / 1000).toFixed(1)} s`;
}
