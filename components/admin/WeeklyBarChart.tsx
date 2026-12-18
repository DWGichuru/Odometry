import type { WeeklyCount } from "@/lib/admin-growth";

const VIEW_W = 430;
const VIEW_H = 170;
const TOP = 24;
const BASELINE = 144;
const BAR_W = 20;
const RADIUS = 4;
const LABEL_EVERY = 3;

function barPath(x: number, height: number): string {
  const r = Math.min(RADIUS, height);
  const top = BASELINE - height;
  return `M${x},${BASELINE}V${top + r}Q${x},${top} ${x + r},${top}H${x + BAR_W - r}Q${x + BAR_W},${top} ${x + BAR_W},${top + r}V${BASELINE}Z`;
}

interface WeeklyBarChartProps {
  weeks: WeeklyCount[];
  unit: string;
}

export default function WeeklyBarChart({ weeks, unit }: WeeklyBarChartProps) {
  const max = Math.max(...weeks.map((w) => w.count), 1);
  const peak = weeks.findIndex((w) => w.count === max);
  const last = weeks.length - 1;
  const slot = VIEW_W / weeks.length;

  return (
    <>
      <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} role="group" aria-label={`${unit} per week`} className="mx-auto w-full max-w-xl">
        <line x1={0} x2={VIEW_W} y1={BASELINE} y2={BASELINE} className="stroke-border" />
        {weeks.map((week, i) => {
          const center = slot * i + slot / 2;
          const height = ((BASELINE - TOP) * week.count) / max;
          const alwaysLabelled = week.count > 0 && (i === peak || i === last);
          return (
            <g
              key={week.weekStart}
              tabIndex={0}
              role="img"
              aria-label={`Week of ${week.label}: ${week.count} ${unit.toLowerCase()}`}
              className="group outline-none"
            >
              <rect
                x={slot * i}
                y={0}
                width={slot}
                height={BASELINE}
                className="fill-transparent group-hover:fill-surface-raised group-focus-visible:fill-surface-raised"
              />
              {week.count > 0 && <path d={barPath(center - BAR_W / 2, height)} className="fill-accent" />}
              <text
                x={center}
                y={BASELINE - height - 7}
                textAnchor="middle"
                className={`fill-foreground text-[12px] font-semibold ${
                  alwaysLabelled ? "" : "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
                }`}
              >
                {week.count}
              </text>
              <text
                x={center}
                y={VIEW_H - 8}
                textAnchor="middle"
                className={`fill-muted text-[11px] ${(last - i) % LABEL_EVERY === 0 ? "" : "hidden"}`}
              >
                {week.label}
              </text>
            </g>
          );
        })}
      </svg>

      <details className="mt-2 text-[13px] text-text-secondary">
        <summary className="cursor-pointer text-xs font-medium text-muted">Show as table</summary>
        <table className="mt-2 w-full">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="py-1 font-medium">Week of</th>
              <th className="py-1 text-right font-medium">{unit}</th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((week) => (
              <tr key={week.weekStart} className="border-t border-border">
                <td className="py-1">{week.label}</td>
                <td className="py-1 text-right tabular-nums">{week.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}
