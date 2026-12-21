"use client";

import { useState, type CSSProperties, type KeyboardEvent } from "react";
import { axisTicks, formatAxis, type ChartColumn } from "@/lib/admin-chart";

export interface ChartSeries {
  key: string;
  label: string;
  color: "series-1" | "series-2" | "series-3" | "bar-base" | "bar-strong";
}

interface BarChartProps {
  /** Names the chart for screen readers. */
  label: string;
  /** Stacked from the bottom in this order. */
  series: ChartSeries[];
  columns: ChartColumn[];
  showTotal: boolean;
}

const FILL: Record<ChartSeries["color"], string> = {
  "series-1": "bg-series-1",
  "series-2": "bg-series-2",
  "series-3": "bg-series-3",
  "bar-base": "bg-bar-base",
  "bar-strong": "bg-bar-strong",
};
const HATCH = "bg-[image:repeating-linear-gradient(-45deg,transparent_0_5px,var(--surface)_5px_8px)]";
/** With more columns than this, axis labels thin out sooner. */
const DENSE_AFTER = 8;

const count = (value: number) => value.toLocaleString("en-US");
const vars = (values: Record<string, number>) =>
  Object.fromEntries(Object.entries(values).map(([name, value]) => [`--${name}`, value])) as CSSProperties;

function columnName(column: ChartColumn): string {
  return column.partial ? `${column.label} (so far)` : column.label;
}

/** Hides labels by container width, counted from the latest so it always shows. */
function axisLabelClass(fromEnd: number, dense: boolean): string {
  if (!dense) return fromEnd % 2 ? "@max-[14em]:hidden" : "";
  if (fromEnd % 6 === 0) return "";
  if (fromEnd % 4 === 0) return "@max-[14em]:hidden";
  return fromEnd % 2 ? "@max-[38em]:hidden" : "@max-[20em]:hidden";
}

export default function BarChart({ label, series, columns, showTotal }: BarChartProps) {
  const lastFull = columns.findLastIndex((column) => !column.partial);
  const [selected, setSelected] = useState(lastFull === -1 ? columns.length - 1 : lastFull);
  const ticks = axisTicks(Math.max(...columns.map((c) => series.reduce((sum, s) => sum + c.values[s.key], 0))));
  const top = ticks.at(-1)!;
  const dense = columns.length > DENSE_AFTER;

  const total = (column: ChartColumn) => series.reduce((sum, s) => sum + column.values[s.key], 0);
  const readoutText = (column: ChartColumn) =>
    [
      ...series.map((s) => `${s.label} ${count(column.values[s.key])}`),
      ...(showTotal ? [`Total ${count(total(column))}`] : []),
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
            <b className="basis-full font-semibold text-foreground">{columnName(column)}</b>
            {series.map((s) => (
              <span key={s.key} className="inline-flex items-baseline gap-[7px]">
                <i className={`size-2.5 flex-none self-center rounded-[3px] ${FILL[s.color]}`} />
                {s.label}
                <em className="font-semibold text-foreground not-italic tabular-nums">{count(column.values[s.key])}</em>
              </span>
            ))}
            {showTotal && (
              <span className="inline-flex items-baseline gap-[7px]">
                Total
                <em className="font-semibold text-foreground not-italic tabular-nums">{count(total(column))}</em>
              </span>
            )}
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
            style={vars({ y: (tick / top) * 100 })}
            className={`absolute inset-x-0 bottom-[calc(var(--y)*1%)] border-t ${
              tick === 0 ? "border-solid border-muted" : "border-dashed border-grid"
            }`}
          >
            <span className="absolute right-[calc(100%+10px)] -top-[0.75em] text-xs leading-normal text-muted tabular-nums">
              {formatAxis(tick)}
            </span>
          </div>
        ))}
        <div className="absolute inset-0 flex">
          {columns.map((column, i) => {
            const filled = series.filter((s) => column.values[s.key] > 0);
            let base = 0;
            return (
              <div
                key={column.label}
                onPointerEnter={() => select(i)}
                onClick={() => select(i)}
                className="relative min-w-0 flex-1"
              >
                {i === selected && <div className="absolute inset-x-px -inset-y-1 rounded-sm bg-band" />}
                {filled.map((s, j) => {
                  const height = (column.values[s.key] / top) * 100;
                  const bar = (
                    <i
                      key={s.key}
                      style={vars({ b: base, t: height })}
                      className={`absolute bottom-[calc(var(--b)*1%)] left-1/2 h-[calc(var(--t)*1%)] w-[min(72%,52px)] -translate-x-1/2 ${FILL[s.color]} ${
                        j === filled.length - 1 ? "rounded-t-md" : ""
                      } ${j > 0 ? "min-h-[5px] border-b-2 border-surface" : ""} ${column.partial ? HATCH : ""}`}
                    />
                  );
                  base += height;
                  return bar;
                })}
                <span
                  className={`absolute top-[calc(100%+8px)] left-1/2 -translate-x-1/2 text-xs whitespace-nowrap ${
                    i === selected ? "font-semibold text-foreground" : "text-muted"
                  } ${axisLabelClass(columns.length - 1 - i, dense)}`}
                >
                  {column.short}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] text-text-secondary">
        {series.map((s) => (
          <li key={s.key} className="flex items-center gap-2">
            <i className={`size-2.5 flex-none rounded-[3px] ${FILL[s.color]}`} />
            {s.label}
          </li>
        ))}
        {columns.some((column) => column.partial) && (
          <li className="flex items-center gap-2">
            <i className={`h-2.5 w-4 flex-none rounded-[3px] ${FILL[series[0].color]} ${HATCH}`} />
            Month in progress
          </li>
        )}
      </ul>

      <details className="mt-4">
        <summary className="inline-flex min-h-8 cursor-pointer items-center text-[13px] font-medium text-accent">
          View as table
        </summary>
        <div className="overflow-x-auto">
          <table className="mt-3 w-full text-[13px] tabular-nums">
            <thead>
              <tr className="text-muted">
                <th scope="col" className="pb-[7px] text-left font-medium">Period</th>
                {series.map((s) => (
                  <th key={s.key} scope="col" className="pb-[7px] pl-4 text-right font-medium">{s.label}</th>
                ))}
                {showTotal && <th scope="col" className="pb-[7px] pl-4 text-right font-medium">Total</th>}
              </tr>
            </thead>
            <tbody>
              {columns.map((column) => (
                <tr key={column.label} className="border-t border-border-light">
                  <th scope="row" className="py-[7px] text-left font-medium whitespace-nowrap">{columnName(column)}</th>
                  {series.map((s) => (
                    <td key={s.key} className="py-[7px] pl-4 text-right">{count(column.values[s.key])}</td>
                  ))}
                  {showTotal && <td className="py-[7px] pl-4 text-right">{count(total(column))}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
