import AdminCard from "@/components/admin/AdminCard";
import NoUsageRecords from "@/components/admin/NoUsageRecords";
import PeriodTag from "@/components/admin/PeriodTag";
import { recordsNote } from "@/lib/admin-events";
import { periodTag, type Period } from "@/lib/admin-period";
import { summarizeSources } from "@/lib/admin-visits";
import { getPayingUserIds, getRecordsSince, getUsageEvents } from "@/lib/services/admin-events";

export const SOURCES_TITLE = "Traffic sources";

const HEAD = "pb-[11px] pl-4 text-right font-medium first:pl-0 first:text-left";
const CELL = "border-t border-border-light py-[11px] pl-4 text-right";

const count = (value: number) => value.toLocaleString("en-US");

export default async function SourcesCard({ period }: { period: Period }) {
  const [events, since, payingUserIds] = await Promise.all([
    getUsageEvents(period),
    getRecordsSince(),
    getPayingUserIds(),
  ]);
  const rows = summarizeSources(events, payingUserIds);

  return (
    <AdminCard title={SOURCES_TITLE} icon="external">
      <PeriodTag className="mb-4">{periodTag(period)}</PeriodTag>
      {rows.length === 0 ? (
        <NoUsageRecords since={since} subject="visits or sign-ups" />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm tabular-nums">
            <thead>
              <tr className="text-[13px] text-muted">
                <th scope="col" className={HEAD}>Source</th>
                <th scope="col" className={HEAD}>Visits</th>
                <th scope="col" className={HEAD}>Accounts</th>
                <th scope="col" className={HEAD}>Paying</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ label, visits, accounts, paying }) => (
                <tr key={label}>
                  <th scope="row" className="border-t border-border-light py-[11px] text-left font-medium break-all">
                    {label}
                  </th>
                  <td className={CELL}>{visits === null ? <span className="text-muted">-</span> : count(visits)}</td>
                  <td className={CELL}>{count(accounts)}</td>
                  <td className={`${CELL} font-semibold`}>{count(paying)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-auto max-w-[75ch] pt-4 text-[13px] text-muted">
        {recordsNote(since, new Date(), period)}
        The campaign name in the link, or else the website that sent the visitor. Paying counts
        accounts created in this period that pay now.
      </p>
    </AdminCard>
  );
}
