import AdminCard from "@/components/admin/AdminCard";
import NoShiftsInPeriod from "@/components/admin/NoShiftsInPeriod";
import PeriodTag from "@/components/admin/PeriodTag";
import { donutArcs } from "@/lib/admin-chart";
import { summarizeFeatureMix } from "@/lib/admin-feature-use";
import { formatRate } from "@/lib/admin-growth";
import { periodTag, type Period } from "@/lib/admin-period";
import { getUsageShifts } from "@/lib/services/admin-usage";
import { EntrySource } from "@/types/shift";

export const ENTRY_METHOD_TITLE = "Entry method";

const RADIUS = 58;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const METHODS = [
  { source: EntrySource.ODOMETER, label: "Odometer", dot: "bg-series-1", stroke: "stroke-series-1" },
  { source: EntrySource.SCREENSHOT, label: "Screenshot", dot: "bg-series-2", stroke: "stroke-series-2" },
  { source: EntrySource.MANUAL, label: "Manual", dot: "bg-series-3", stroke: "stroke-series-3" },
];

const shifts = (count: number) => `${count.toLocaleString("en-US")} ${count === 1 ? "shift" : "shifts"}`;

export default async function EntryMethodCard({ period }: { period: Period }) {
  const mix = summarizeFeatureMix(await getUsageShifts(), new Date(), period);
  const arcs = donutArcs(
    METHODS.map(({ source }) => ({ key: source, count: mix.entrySources[source].count })),
    CIRCUMFERENCE,
  );

  return (
    <AdminCard title={ENTRY_METHOD_TITLE} icon="camera">
      <PeriodTag className="mb-4">{periodTag(period)}</PeriodTag>
      {mix.totalShifts === 0 ? (
        <NoShiftsInPeriod period={period} />
      ) : (
        <div className="my-auto grid grid-cols-1 items-center gap-3 max-[67.5em]:grid-cols-[minmax(0,11.875rem)_1fr] max-[67.5em]:gap-6 max-[42.5em]:grid-cols-1 max-[42.5em]:gap-4">
          <div className="relative mx-auto w-[10.625rem] max-w-full max-[67.5em]:mx-0 max-[67.5em]:w-auto max-[42.5em]:mx-auto max-[42.5em]:w-[11.25rem]">
            <svg viewBox="0 0 140 140" aria-hidden="true" className="block w-full">
              <g transform="rotate(-90 70 70)">
                {arcs.map(({ key, length, start }) => (
                  <circle
                    key={key}
                    cx="70"
                    cy="70"
                    r={RADIUS}
                    strokeWidth="11"
                    strokeDasharray={`${length} ${CIRCUMFERENCE - length}`}
                    strokeDashoffset={-start}
                    className={`fill-none ${METHODS.find((m) => m.source === key)!.stroke}`}
                  />
                ))}
              </g>
            </svg>
            <p className="absolute inset-0 grid place-content-center text-center text-xs text-muted">
              <strong className="block text-[1.75rem] leading-[1.1] font-semibold tracking-[-0.035em] text-foreground">
                {mix.totalShifts.toLocaleString("en-US")}
              </strong>
              {mix.totalShifts === 1 ? "shift" : "shifts"}
            </p>
          </div>
          <ul className="text-sm">
            {METHODS.map(({ source, label, dot }) => (
              <li key={source} className="flex items-center gap-2.5 border-border-light py-2.5 [&+&]:border-t">
                <i aria-hidden="true" className={`size-2.5 flex-none rounded-[3px] ${dot}`} />
                {label}
                <b className="ml-auto text-right font-semibold tabular-nums">
                  {formatRate(mix.entrySources[source].rate)}
                  <small className="block text-xs font-normal text-muted">{shifts(mix.entrySources[source].count)}</small>
                </b>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="mt-auto max-w-[75ch] pt-4 text-[13px] text-muted">
        Odometer includes readings the driver typed. Screenshots imported on iOS versions
        before 1.4 count as manual, so screenshots can read low.
      </p>
    </AdminCard>
  );
}
