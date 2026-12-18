import { formatRate } from "@/lib/admin-growth";
import { COHORT_MONTHS, RETENTION_WEEKS, type RetentionCohort } from "@/lib/admin-retention";

interface RetentionTableProps {
  cohorts: RetentionCohort[];
}

export default function RetentionTable({ cohorts }: RetentionTableProps) {
  if (cohorts.length === 0) {
    return <p className="text-[13px] text-muted">No sign-ups in the last {COHORT_MONTHS} months.</p>;
  }

  return (
    <table className="w-full text-[13px]">
      <thead>
        <tr className="text-left text-xs text-muted">
          <th scope="col" className="pb-2 font-medium">Signed up</th>
          {RETENTION_WEEKS.map((week) => (
            <th key={week} scope="col" className="pb-2 text-right font-medium">Week {week}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {cohorts.map((cohort) => (
          <tr key={cohort.month} className="border-t border-border align-top">
            <th scope="row" className="py-2 text-left font-medium">
              {cohort.label}
              <span className="block text-xs font-normal text-muted">
                {cohort.signUps} {cohort.signUps === 1 ? "account" : "accounts"}
              </span>
            </th>
            {cohort.weeks.map((cell) => (
              <td key={cell.week} className="py-2 text-right tabular-nums">
                {cell.rate === null ? (
                  <span className="text-muted">Too early</span>
                ) : (
                  <>
                    <span className="font-semibold">{formatRate(cell.rate)}</span>
                    <span className="block text-xs text-muted">
                      {cell.retained} of {cell.eligible}
                    </span>
                  </>
                )}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
