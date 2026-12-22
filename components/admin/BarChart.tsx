"use client";

import { useState, type CSSProperties, type KeyboardEvent, type ReactElement } from "react";
import { axisTicks, formatAxis, formatAxisUsd, formatPercent, type ChartColumn } from "@/lib/admin-chart";
import { formatMoney } from "@/lib/currency";

export interface ChartSeries {
  key: string;
  label: string;
  color: "series-1" | "series-2" | "series-3" | "bar-base" | "bar-strong" | "loss";
  /** Drawn down from zero. Its values stay positive. */
  below?: boolean;
  /** Drawn narrower, from zero, in front of the stack: a part of it, not added to it. */
  inside?: boolean;
}

interface BarChartProps {
  /** Names the chart for screen readers. */
  label: string;
  /** Stacked away from zero in this order. */
  series: ChartSeries[];
  columns: ChartColumn[];
  showTotal: boolean;
  /** Names the total column, "Total" by default. */
  totalLabel?: string;
  /** "percent" values are rates from 0 to 1. */
  unit?: Unit;
  /** The total subtracts series drawn below zero and shows a sign, such as "+90". */
  signedTotal?: boolean;
  /** Text-only columns after the series, such as Share. Values come from each column's `text`. */
  extra?: { key: string; label: string }[];
  /** The hatched key entry. */
  partialLabel?: string;
  /** The dashed key entry, shown when a column has a pending series. */
  pendingLabel?: string;
  /** Axis labels are dates, such as "Nov 16", so they thin out sooner. */
  dates?: boolean;
}

const FILL: Record<ChartSeries["color"], string> = {
  "series-1": "bg-series-1",
  "series-2": "bg-series-2",
  "series-3": "bg-series-3",
  "bar-base": "bg-bar-base",
  "bar-strong": "bg-bar-strong",
  loss: "bg-loss",
};
type Unit = "count" | "usd" | "percent";

const PENDING_TEXT = "Too early";
const HATCH = "bg-[image:repeating-linear-gradient(-45deg,transparent_0_5px,var(--surface)_5px_8px)]";
/** With more columns than this, axis labels thin out sooner. */
const DENSE_AFTER = 8;

const count = (value: number) => value.toLocaleString("en-US");
const usd = (value: number) => formatMoney(value, "USD");
const vars = (values: Record<string, number>) =>
  Object.fromEntries(Object.entries(values).map(([name, value]) => [`--${name}`, value])) as CSSProperties;

function columnName(column: ChartColumn): string {
  return column.partial ? `${column.label} (so far)` : column.label;
}

/** Hides labels by container width, counted from the latest so it always shows. */
function axisLabelClass(fromEnd: number, dense: boolean, dates: boolean): string {
  if (!dense) return fromEnd % 2 ? (dates ? "@max-[20em]:hidden" : "@max-[14em]:hidden") : "";
  // Dates are wider than month names, so keep one label in four once the chart narrows.
  if (dates) return fromEnd % 4 ? "@max-[38em]:hidden" : "";
  if (fromEnd % 6 === 0) return "";
  if (fromEnd % 4 === 0) return "@max-[14em]:hidden";
  return fromEnd % 2 ? "@max-[38em]:hidden" : "@max-[20em]:hidden";
}

const sumOf = (column: ChartColumn, series: ChartSeries[]) =>
  series.reduce((sum, s) => sum + column.values[s.key], 0);

/** How the chart prints values, totals, and axis labels. */
function chartFormat(series: ChartSeries[], unit: Unit, signedTotal: boolean) {
  const above = series.filter((s) => !s.below && !s.inside);
  const below = series.filter((s) => s.below);
  const inside = series.filter((s) => s.inside);
  const value = unit === "usd" ? usd : unit === "percent" ? formatPercent : count;
  const total = (column: ChartColumn) =>
    signedTotal ? sumOf(column, above) - sumOf(column, below) : sumOf(column, [...above, ...below]);
  const totalText = (column: ChartColumn) => {
    const sum = total(column);
    return signedTotal && sum > 0 ? `+${value(sum)}` : value(sum);
  };
  // Labels below zero show their size: the chart reads "50 lost", not "-50".
  const axis = (tick: number) =>
    (unit === "usd" ? formatAxisUsd : unit === "percent" ? formatPercent : formatAxis)(Math.abs(tick));
  const cell = (column: ChartColumn, s: ChartSeries) =>
    column.pending?.includes(s.key) ? PENDING_TEXT : value(column.values[s.key]);
  return { above, below, inside, value, cell, totalText, axis };
}

type Format = ReturnType<typeof chartFormat>;

interface ColumnBarsProps {
  column: ChartColumn;
  format: Format;
  /** Maps a value to a percentage of the plot height, from its bottom. */
  y: (value: number) => number;
}

function ColumnBars({ column, format, y }: ColumnBarsProps) {
  if (column.missing) return null;
  const zero = y(0);
  const bars: ReactElement[] = [];
  for (const [group, up] of [[format.above, true], [format.below, false]] as const) {
    const filled = group.filter((s) => column.values[s.key] > 0);
    let edge = zero;
    filled.forEach((s, j) => {
      const height = y(column.values[s.key]) - zero;
      const outer = j === filled.length - 1;
      bars.push(
        <i
          key={s.key}
          style={vars({ b: up ? edge : edge - height, t: height })}
          className={`absolute bottom-[calc(var(--b)*1%)] left-1/2 h-[calc(var(--t)*1%)] w-[min(72%,52px)] -translate-x-1/2 ${FILL[s.color]} ${
            outer ? (up ? "rounded-t-md" : "rounded-b-md") : ""
          } ${j > 0 ? `min-h-[5px] ${up ? "border-b-2" : "border-t-2"} border-surface` : ""} ${column.partial ? HATCH : ""}`}
        />,
      );
      edge += up ? height : -height;
    });
  }
  const narrow = "absolute left-1/2 w-[min(44%,32px)] -translate-x-1/2";
  for (const s of format.inside) {
    if (column.pending?.includes(s.key)) {
      // A column still in progress is hatched already, so it needs no marker.
      if (column.partial) continue;
      bars.push(
        <i
          key={s.key}
          style={vars({ b: zero })}
          className={`${narrow} bottom-[calc(var(--b)*1%)] h-7 rounded-t-sm border-2 border-b-0 border-dashed border-surface`}
        />,
      );
    } else if (column.values[s.key] > 0) {
      bars.push(
        <i
          key={s.key}
          style={vars({ b: zero, t: y(column.values[s.key]) - zero })}
          className={`${narrow} bottom-[calc(var(--b)*1%)] h-[calc(var(--t)*1%)] rounded-t-sm ${FILL[s.color]} ${column.partial ? HATCH : ""}`}
        />,
      );
    }
  }
  return bars;
}

interface TableProps {
  series: ChartSeries[];
  showTotal: boolean;
  totalLabel: string;
  extra: { key: string; label: string }[];
  format: Format;
}

function Readout({ column, series, showTotal, totalLabel, extra, format }: TableProps & { column: ChartColumn }) {
  const item = "inline-flex items-baseline gap-[7px]";
  const figure = "font-semibold text-foreground not-italic tabular-nums";
  return (
    <>
      <b className="basis-full font-semibold text-foreground">{columnName(column)}</b>
      {column.missing ? (
        <span>{column.missing}</span>
      ) : (
        <>
          {series.map((s) => (
            <span key={s.key} className={item}>
              <i className={`size-2.5 flex-none self-center rounded-[3px] ${FILL[s.color]}`} />
              {s.label}
              <em className={figure}>{format.cell(column, s)}</em>
            </span>
          ))}
          {showTotal && (
            <span className={item}>
              {totalLabel}
              <em className={figure}>{format.totalText(column)}</em>
            </span>
          )}
          {extra.map((e) => (
            <span key={e.key} className={item}>
              {e.label}
              <em className={figure}>{column.text?.[e.key]}</em>
            </span>
          ))}
        </>
      )}
    </>
  );
}

function DataTable({ columns, series, showTotal, totalLabel, extra, format }: TableProps & { columns: ChartColumn[] }) {
  const head = "pb-[7px] pl-4 text-right font-medium";
  const cell = "py-[7px] pl-4 text-right";
  return (
    <table className="mt-3 w-full text-[13px] tabular-nums">
      <thead>
        <tr className="text-muted">
          <th scope="col" className="pb-[7px] text-left font-medium">Period</th>
          {series.map((s) => (
            <th key={s.key} scope="col" className={head}>{s.label}</th>
          ))}
          {showTotal && <th scope="col" className={head}>{totalLabel}</th>}
          {extra.map((e) => (
            <th key={e.key} scope="col" className={head}>{e.label}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {columns.map((column) => (
          <tr key={column.label} className="border-t border-border-light">
            <th scope="row" className="py-[7px] text-left font-medium whitespace-nowrap">{columnName(column)}</th>
            {column.missing ? (
              <td colSpan={series.length + (showTotal ? 1 : 0) + extra.length} className={`${cell} text-text-secondary`}>
                {column.missing}
              </td>
            ) : (
              <>
                {series.map((s) => (
                  <td key={s.key} className={cell}>{format.cell(column, s)}</td>
                ))}
                {showTotal && <td className={cell}>{format.totalText(column)}</td>}
                {extra.map((e) => (
                  <td key={e.key} className={cell}>{column.text?.[e.key]}</td>
                ))}
              </>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function BarChart({
  label,
  series,
  columns,
  showTotal,
  totalLabel = "Total",
  unit = "count",
  signedTotal = false,
  extra = [],
  partialLabel = "Month in progress",
  pendingLabel = "Too early to count",
  dates = false,
}: BarChartProps) {
  // Starts on the newest column with every figure in, as the mockups do.
  const lastFull = columns.findLastIndex((column) => !column.partial && !column.pending?.length);
  const [selected, setSelected] = useState(lastFull === -1 ? columns.length - 1 : lastFull);
  const format = chartFormat(series, unit, signedTotal);
  const shown = columns.filter((column) => !column.missing);
  // Rates get ticks in whole percents, then go back to 0 to 1 like their values.
  const scale = unit === "percent" ? 100 : 1;
  const ticks = axisTicks(
    Math.max(0, ...shown.map((c) => sumOf(c, format.above))) * scale,
    -Math.max(0, ...shown.map((c) => sumOf(c, format.below))) * scale,
  ).map((tick) => tick / scale);
  const low = ticks[0];
  const span = ticks.at(-1)! - low;
  const y = (value: number) => ((value - low) / span) * 100;
  const dense = columns.length > DENSE_AFTER;

  const readoutText = (column: ChartColumn) =>
    column.missing ??
    [
      ...series.map((s) => `${s.label} ${format.cell(column, s)}`),
      ...(showTotal ? [`${totalLabel} ${format.totalText(column)}`] : []),
      ...extra.map((e) => `${e.label} ${column.text?.[e.key] ?? ""}`),
    ].join(", ");

  const select = (index: number) => setSelected(Math.max(0, Math.min(columns.length - 1, index)));
  const onKeyDown = (event: KeyboardEvent) => {
    const next = {
      ArrowLeft: selected - 1,
      ArrowDown: selected - 1,
      ArrowRight: selected + 1,
      ArrowUp: selected + 1,
      Home: 0,
      End: columns.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    select(next);
  };
  const tableProps = { series, showTotal, totalLabel, extra, format };

  return (
    <div className="@container">
      <div className="mb-4 grid" aria-hidden="true">
        {columns.map((column, i) => (
          <div
            key={column.label}
            className={`col-start-1 row-start-1 flex flex-wrap items-baseline gap-x-5 gap-y-1 rounded-md bg-surface-raised px-3.5 py-2.5 text-[13px] text-text-secondary max-[42.5em]:gap-x-4 ${
              i === selected ? "" : "invisible"
            }`}
          >
            <Readout column={column} {...tableProps} />
          </div>
        ))}
      </div>

      <div
        tabIndex={0}
        role="slider"
        aria-label={`${label}. Use the arrow keys to move between periods`}
        aria-valuemin={1}
        aria-valuemax={columns.length}
        aria-valuenow={selected + 1}
        aria-valuetext={`${columnName(columns[selected])}: ${readoutText(columns[selected])}`}
        onKeyDown={onKeyDown}
        className="relative mt-2 mb-10 ml-13 h-[250px] rounded-sm focus-visible:outline-2 focus-visible:outline-offset-[6px] focus-visible:outline-accent max-[42.5em]:h-[210px]"
      >
        {ticks.map((tick) => (
          <div
            key={tick}
            style={vars({ y: y(tick) })}
            className={`absolute inset-x-0 bottom-[calc(var(--y)*1%)] border-t ${
              tick === 0 ? "border-solid border-muted" : "border-dashed border-grid"
            }`}
          >
            <span className="absolute right-[calc(100%+10px)] -top-[0.75em] text-xs leading-normal text-muted tabular-nums">
              {format.axis(tick)}
            </span>
          </div>
        ))}
        <div className="absolute inset-0 flex">
          {columns.map((column, i) => (
            <div
              key={column.label}
              onPointerEnter={() => select(i)}
              onClick={() => select(i)}
              className="relative min-w-0 flex-1"
            >
              {i === selected && <div className="absolute inset-x-px -inset-y-1 rounded-sm bg-band" />}
              <ColumnBars column={column} format={format} y={y} />
              <span
                className={`absolute top-[calc(100%+8px)] left-1/2 -translate-x-1/2 text-xs whitespace-nowrap ${
                  i === selected ? "font-semibold text-foreground" : "text-muted"
                } ${axisLabelClass(columns.length - 1 - i, dense, dates)}`}
              >
                {column.short}
              </span>
            </div>
          ))}
        </div>
      </div>

      <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] text-text-secondary">
        {series.map((s) => (
          <li key={s.key} className="flex items-center gap-2">
            <i className={`size-2.5 flex-none rounded-[3px] ${FILL[s.color]}`} />
            {s.label}
          </li>
        ))}
        {columns.some((column) => !column.partial && column.pending?.length) && (
          <li className="flex items-center gap-2">
            <i className="h-2.5 w-4 flex-none rounded-[3px] border-2 border-dashed border-bar-base" />
            {pendingLabel}
          </li>
        )}
        {columns.some((column) => column.partial) && (
          <li className="flex items-center gap-2">
            <i className={`h-2.5 w-4 flex-none rounded-[3px] ${FILL[series[0].color]} ${HATCH}`} />
            {partialLabel}
          </li>
        )}
      </ul>

      <details className="mt-4">
        <summary className="inline-flex min-h-8 cursor-pointer items-center text-[13px] font-medium text-accent">
          View as table
        </summary>
        <div className="overflow-x-auto">
          <DataTable columns={columns} {...tableProps} />
        </div>
      </details>
    </div>
  );
}
