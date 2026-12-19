import type { CSSProperties } from "react";
import { formatRate } from "@/lib/admin-growth";
import { heatMix, RETENTION_WEEKS, type RetentionCell, type RetentionCohort } from "@/lib/admin-retention";

const CELL = "rounded-sm px-2.5 py-2 text-center max-[42.5em]:px-1 max-[22em]:px-0.5";
const SMALL = "block text-xs font-normal max-[22em]:text-[11px]";

function HeatCell({ cell }: { cell: RetentionCell }) {
  if (cell.rate === null) {
    return <td className={`${CELL} bg-surface-raised text-[13px] text-muted`}>Too early</td>;
  }
  return (
    <td
      style={{ "--mix": `${heatMix(cell.rate)}%` } as CSSProperties}
      className={`${CELL} bg-[color-mix(in_srgb,var(--series-1)_var(--mix),var(--surface))] font-semibold`}
    >
      {formatRate(cell.rate)}
      <small className={SMALL}>
        {cell.retained} of {cell.eligible}
      </small>
    </td>
  );
}

export default function RetentionTable({ cohorts }: { cohorts: RetentionCohort[] }) {
  return (
    <table className="-mx-1 w-[calc(100%+8px)] table-fixed border-separate border-spacing-1 text-sm tabular-nums">
      <thead>
        <tr className="text-[13px] text-muted">
          <th scope="col" className="px-1 pb-1 text-left font-medium">Signed up</th>
          {RETENTION_WEEKS.map((week) => (
            <th key={week} scope="col" className="px-1 pb-1 font-medium">Week {week}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {cohorts.map((cohort) => (
          <tr key={cohort.month}>
            <th scope="row" className="py-2 pl-1 text-left font-medium">
              {cohort.label}
              <small className={`${SMALL} text-muted`}>
                {cohort.signUps} {cohort.signUps === 1 ? "account" : "accounts"}
              </small>
            </th>
            {cohort.weeks.map((cell) => (
              <HeatCell key={cell.week} cell={cell} />
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
