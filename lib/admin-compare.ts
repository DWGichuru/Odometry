import { formatDay } from "@/lib/admin-format";
import { rate } from "@/lib/admin-growth";
import type { EngagementStats } from "@/lib/admin-engagement";

export const COMPARE_OPTIONS = [
  { days: 30, label: "A month ago" },
  { days: 90, label: "Three months ago" },
] as const;

export type CompareDays = (typeof COMPARE_OPTIONS)[number]["days"];

export interface Change {
  /** "none" means there is nothing earlier to compare with. */
  direction: "up" | "down" | "flat" | "none";
  label: string;
}

export interface Comparison {
  change: Change | null;
  detail: string;
}

/** Reads the `compare` URL parameter; anything unknown means a month ago. */
export function parseCompare(value: string | string[] | undefined): CompareDays {
  return value === "90" ? 90 : 30;
}

export function percentChange(current: number, previous: number): Change | null {
  const share = rate(current - previous, previous);
  if (share === null) return null;
  const percent = Math.round(share * 100);
  if (percent === 0) return { direction: "flat", label: "No change" };
  return {
    direction: percent > 0 ? "up" : "down",
    label: `${Math.abs(percent).toLocaleString("en-US")}%`,
  };
}

/** Compares two rates in whole percentage points, as the page shows them. */
export function pointChange(current: number, previous: number): Change {
  const points = Math.round(current * 100) - Math.round(previous * 100);
  if (points === 0) return { direction: "flat", label: "No change" };
  const size = Math.abs(points);
  return { direction: points > 0 ? "up" : "down", label: `${size} ${size === 1 ? "point" : "points"}` };
}

export const NO_EARLIER_DATA: Change = { direction: "none", label: "No earlier data" };

interface ActivityHistory {
  /** Figures as of the earlier day. */
  earlier: EngagementStats;
  firstShiftAt: Date | null;
  compareDays: CompareDays;
}

/** Null figures are averages with no active drivers to divide by. */
export function compareActivity(
  current: number | null,
  previous: number | null,
  { earlier, firstShiftAt, compareDays }: ActivityHistory,
  decimals = 0,
): Comparison {
  const ago = compareDays === 90 ? "three months ago" : "a month ago";
  if (!firstShiftAt) return { change: null, detail: "No shifts logged yet" };
  if (earlier.monthly + earlier.dormant === 0) {
    return { change: NO_EARLIER_DATA, detail: `First shift logged on ${formatDay(firstShiftAt)}` };
  }
  if (previous === null) return { change: NO_EARLIER_DATA, detail: `No active drivers ${ago}` };

  // Compare what the page shows, so two equal figures never show a change.
  const shown = (value: number) => Number(value.toFixed(decimals));
  return {
    change: current === null ? null : percentChange(shown(current), shown(previous)),
    detail: `${previous.toLocaleString("en-US", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })} ${ago}`,
  };
}
