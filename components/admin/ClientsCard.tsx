import AdminCard from "@/components/admin/AdminCard";
import Facts from "@/components/admin/Facts";
import NoUsageRecords from "@/components/admin/NoUsageRecords";
import PeriodTag from "@/components/admin/PeriodTag";
import { countIosVersions, summarizeClients, type ClientUse } from "@/lib/admin-app-use";
import { formatAverage } from "@/lib/admin-engagement";
import { recordsNote } from "@/lib/admin-events";
import { periodTag, type Period } from "@/lib/admin-period";
import { getRecordsSince, getUsageEvents } from "@/lib/services/admin-events";

export const CLIENTS_TITLE = "Web and iOS";

const MAX_VERSIONS = 4;
const HEAD = "pb-[11px] pl-4 text-right font-medium first:pl-0 first:text-left";
const CELL = "border-t border-border-light py-[11px] pl-4 text-right font-semibold";

const count = (value: number) => value.toLocaleString("en-US");

const ROWS: { label: string; value: (use: ClientUse) => string }[] = [
  { label: "Active drivers", value: (use) => count(use.drivers) },
  { label: "Active drivers per day", value: (use) => formatAverage(use.driversPerDay) },
  { label: "Times opened", value: (use) => count(use.opens) },
];

export default async function ClientsCard({ period }: { period: Period }) {
  const [events, since] = await Promise.all([getUsageEvents(period), getRecordsSince()]);
  const now = new Date();
  const use = summarizeClients(events, now, period, since);
  const versions = countIosVersions(events);
  const older = versions.slice(MAX_VERSIONS).reduce((sum, { drivers }) => sum + drivers, 0);

  return (
    <AdminCard title={CLIENTS_TITLE} icon="grid">
      <PeriodTag className="mb-4">{periodTag(period)}</PeriodTag>
      {use.WEB.drivers + use.IOS.drivers === 0 ? (
        <NoUsageRecords since={since} subject="signed-in use" />
      ) : (
        <>
          <table className="w-full text-sm tabular-nums">
            <thead>
              <tr className="text-[13px] text-muted">
                <th scope="col" className={HEAD}><span className="sr-only">Figure</span></th>
                <th scope="col" className={HEAD}>Website</th>
                <th scope="col" className={HEAD}>iOS app</th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map(({ label, value }) => (
                <tr key={label}>
                  <th scope="row" className="border-t border-border-light py-[11px] text-left font-medium">
                    {label}
                  </th>
                  <td className={CELL}>{value(use.WEB)}</td>
                  <td className={CELL}>{value(use.IOS)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {versions.length > 0 && (
            <>
              <h3 className="mt-5 text-[15px] font-semibold">iOS drivers by latest version</h3>
              <Facts
                facts={[
                  ...versions.slice(0, MAX_VERSIONS).map(({ version, drivers }) => ({
                    label: version ?? "Version not reported",
                    value: count(drivers),
                  })),
                  ...(older > 0 ? [{ label: "Other versions", value: count(older) }] : []),
                ]}
              />
            </>
          )}
        </>
      )}
      <p className="mt-auto max-w-[75ch] pt-4 text-[13px] text-muted">
        {recordsNote(since, now, period)}
        Active means a page view on the website or the app coming to the front on iOS. A driver who
        uses both counts in each column. Drivers who turned usage records off are missing.
      </p>
    </AdminCard>
  );
}
