export interface ChartColumn {
  /** Full name for the readout and table, such as "Nov 2026". */
  label: string;
  /** Axis label, such as "Nov". */
  short: string;
  values: Record<string, number>;
  /** The period is still in progress. */
  partial: boolean;
}

export const MAX_MONTHS = 12;
const AXIS_STEPS = 5;
const NICE_STEPS = [1, 2, 2.5, 5, 10];

const monthKey = (at: Date) => at.getUTCFullYear() * 12 + at.getUTCMonth();

/**
 * One column per UTC calendar month, from the first row's month to `now`'s, keeping the
 * last `MAX_MONTHS`. Months without rows are zero.
 */
export function countByMonth<R extends { createdAt: Date }, K extends string>(
  rows: R[],
  keys: readonly K[],
  keyOf: (row: R) => K,
  now: Date,
): ChartColumn[] {
  if (rows.length === 0) return [];
  const last = monthKey(now);
  const first = Math.max(Math.min(...rows.map((row) => monthKey(row.createdAt))), last - MAX_MONTHS + 1);

  const columns = Array.from({ length: last - first + 1 }, (_, i) => {
    const key = first + i;
    const start = new Date(Date.UTC(Math.floor(key / 12), key % 12, 1));
    const month = start.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
    return {
      label: `${month} ${start.getUTCFullYear()}`,
      short: month,
      values: Object.fromEntries(keys.map((series) => [series, 0])) as Record<string, number>,
      partial: key === last,
    };
  });

  for (const row of rows) {
    const index = monthKey(row.createdAt) - first;
    if (index >= 0 && index < columns.length) columns[index].values[keyOf(row)] += 1;
  }
  return columns;
}

/** Evenly spaced axis values from 0, with a round whole-number step, since they count things. */
export function axisTicks(max: number): number[] {
  const rough = Math.max(max / AXIS_STEPS, 1);
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = NICE_STEPS.map((n) => n * power).find((n) => n >= rough && Number.isInteger(n))!;
  return Array.from({ length: AXIS_STEPS + 1 }, (_, i) => i * step);
}

export function formatAxis(value: number): string {
  if (value >= 1_000_000) return `${Number((value / 1_000_000).toFixed(2))}M`;
  if (value >= 1_000) return `${Number((value / 1_000).toFixed(2))}K`;
  return value.toLocaleString("en-US");
}

export interface DonutArc {
  key: string;
  /** Stroke length of the visible arc. */
  length: number;
  /** Where the arc starts along the circle, from the top. */
  start: number;
}

/** Arcs for each nonzero count, with a small gap between neighbours. */
export function donutArcs(counts: { key: string; count: number }[], circumference: number, gap = 2.5): DonutArc[] {
  const total = counts.reduce((sum, { count }) => sum + count, 0);
  const shown = counts.filter(({ count }) => count > 0);
  const spacing = shown.length > 1 ? gap : 0;
  let start = 0;
  return shown.map(({ key, count }) => {
    const span = (count / total) * circumference;
    const arc = { key, length: Math.max(span - spacing, 0), start };
    start += span;
    return arc;
  });
}
