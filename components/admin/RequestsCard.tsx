import AdminCard from "@/components/admin/AdminCard";
import Facts from "@/components/admin/Facts";
import NoUsageRecords from "@/components/admin/NoUsageRecords";
import PeriodTag from "@/components/admin/PeriodTag";
import ShareRow, { SHARE_NOTE } from "@/components/admin/ShareRow";
import { summarizeRequests } from "@/lib/admin-app-use";
import { recordsNote } from "@/lib/admin-events";
import { periodTag, type Period } from "@/lib/admin-period";
import { MONTHLY_CAP } from "@/lib/insight-limits";
import { getRecordsSince, getUsageEvents } from "@/lib/services/admin-events";

export const REQUESTS_TITLE = "Insight requests and exports";

export default async function RequestsCard({ period }: { period: Period }) {
  const [events, since] = await Promise.all([getUsageEvents(period), getRecordsSince()]);
  const { insightsFailed, turnedAway, exports } = summarizeRequests(events);

  return (
    <AdminCard title={REQUESTS_TITLE} icon="bulb">
      <PeriodTag className="mb-4">{periodTag(period)}</PeriodTag>
      {insightsFailed.total + turnedAway + exports.csv + exports.pdf === 0 ? (
        <NoUsageRecords since={since} subject="insight requests or exports" />
      ) : (
        <>
          <ul className="grid gap-4 text-sm">
            <ShareRow label="Insight requests that failed" share={insightsFailed} noun="requests" />
          </ul>
          <Facts
            facts={[
              {
                label: "Drivers who wanted more insights",
                detail: `Asked again after ${MONTHLY_CAP} in a month`,
                value: turnedAway.toLocaleString("en-US"),
              },
              { label: "PDF exports", value: exports.pdf.toLocaleString("en-US") },
              { label: "CSV exports", value: exports.csv.toLocaleString("en-US") },
            ]}
          />
        </>
      )}
      <p className="mt-auto max-w-[75ch] pt-4 text-[13px] text-muted">
        {recordsNote(since, new Date(), period)}
        Requests refused for too few shifts or a lapsed plan aren&rsquo;t failures. {SHARE_NOTE}
      </p>
    </AdminCard>
  );
}
