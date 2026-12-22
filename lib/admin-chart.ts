export interface ChartColumn {
  /** Full name for the readout and table, such as "Nov 2026". */
  label: string;
  /** Axis label, such as "Nov". */
  short: string;
  values: Record<string, number>;
  /** The period is still in progress. */
  partial: boolean;
  /** Why the column has no figures, such as "No snapshot". Shown instead of its values. */
  missing?: string;
  /** Series with no figure yet, shown as "Too early" and drawn as a dashed marker. */
  pending?: string[];
  /** Values for the chart's text-only columns, such as Share. */
  text?: Record<string, string>;
}

export const MAX_MONTHS = 12;
const AXIS_STEPS = 5;
const NICE_STEPS = [1, 2, 2.5, 5, 10];

/** Months since year 0, so consecutive months differ by one. */
export const monthKey = (at: Date) => at.getUTCFullYear() * 12 + at.getUTCMonth();

/**
 * One zeroed column per UTC calendar month, from `firstKey` to `now`'s month, keeping the
 * last `MAX_MONTHS`. The month in progress is partial.
 */
export function monthColumns(firstKey: number, now: Date, keys: readonly string[]): ChartColumn[] {
  const last = monthKey(now);
  const first = Math.max(firstKey, last - MAX_MONTHS + 1);
  return Array.from({ length: last - first + 1 }, (_, i) => {
    const key = first + i;
    const start = new Date(Date.UTC(Math.floor(key / 12), key % 12, 1));
    const month = start.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
    return {
      label: `${month} ${start.getUTCFullYear()}`,
      short: month,
      values: Object.fromEntries(keys.map((series) => [series, 0])),
      partial: key === last,
    };
  });
}

/** The month key of the oldest column `monthColumns` returned. */
export const firstColumnKey = (columns: ChartColumn[], now: Date) => monthKey(now) - columns.length + 1;

/** One column per UTC month from the first row's month to `now`'s, counting rows by `keyOf`. */
export function countByMonth<R extends { createdAt: Date }, K extends string>(
  rows: R[],
  keys: readonly K[],
  keyOf: (row: R) => K,
  now: Date,
): ChartColumn[] {
  if (rows.length === 0) return [];
  const columns = monthColumns(Math.min(...rows.map((row) => monthKey(row.createdAt))), now, keys);
  const first = firstColumnKey(columns, now);

  for (const row of rows) {
    const index = monthKey(row.createdAt) - first;
    if (index >= 0 && index < columns.length) columns[index].values[keyOf(row)] += 1;
  }
  return columns;
}

/**
 * Evenly spaced axis values with a round whole-number step, since they count things. From 0
 * it is always five steps; with a negative `min` it covers both sides of zero.
 */
export function axisTicks(max: number, min = 0): number[] {
  const rough = Math.max((max - Math.min(min, 0)) / AXIS_STEPS, 1);
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = NICE_STEPS.map((n) => n * power).find((n) => n >= rough && Number.isInteger(n))!;
  if (min >= 0) return Array.from({ length: AXIS_STEPS + 1 }, (_, i) => i * step);

  const low = Math.floor(min / step) * step;
  const high = Math.max(Math.ceil(max / step) * step, 0);
  return Array.from({ length: (high - low) / step + 1 }, (_, i) => low + i * step);
}

export function formatAxis(value: number): string {
  if (value >= 1_000_000) return `${Number((value / 1_000_000).toFixed(2))}M`;
  if (value >= 1_000) return `${Number((value / 1_000).toFixed(2))}K`;
  return value.toLocaleString("en-US");
}

export function formatAxisUsd(value: number): string {
  return `$${formatAxis(value)}`;
}

/** A rate from 0 to 1 as a whole percent, such as "40%". */
export function formatPercent(value: number): string {
  return `${Math.round(value * 100)}%`;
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

export interface GaugeSegment {
  /** SVG path in the gauge's 300 x 150 box, centred at (150, 150). */
  d: string;
  on: boolean;
}

const GAUGE_SEGMENTS = 25;
const GAUGE_GAP_DEGREES = 1.2;

/** A half-ring of equal segments, lit from the left in proportion to `share` (0 to 1). */
export function gaugeSegments(share: number | null, inner = 96, outer = 142): GaugeSegment[] {
  const lit = share === null ? 0 : Math.round(Math.min(Math.max(share, 0), 1) * GAUGE_SEGMENTS);
  const span = 180 / GAUGE_SEGMENTS;
  const point = (radius: number, degrees: number) => {
    const angle = (degrees * Math.PI) / 180;
    return `${(150 + radius * Math.cos(angle)).toFixed(1)} ${(150 - radius * Math.sin(angle)).toFixed(1)}`;
  };
  return Array.from({ length: GAUGE_SEGMENTS }, (_, i) => {
    const start = 180 - i * span - GAUGE_GAP_DEGREES / 2;
    const end = start - span + GAUGE_GAP_DEGREES;
    return {
      d: `M${point(inner, start)}L${point(outer, start)}A${outer} ${outer} 0 0 1 ${point(outer, end)}L${point(inner, end)}A${inner} ${inner} 0 0 0 ${point(inner, start)}Z`,
      on: i < lit,
    };
  });
}
