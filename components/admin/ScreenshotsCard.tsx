import AdminCard from "@/components/admin/AdminCard";
import NoUsageRecords from "@/components/admin/NoUsageRecords";
import PeriodTag from "@/components/admin/PeriodTag";
import ShareRow, { SHARE_NOTE } from "@/components/admin/ShareRow";
import { summarizeScreenshots } from "@/lib/admin-app-use";
import { recordsNote } from "@/lib/admin-events";
import { periodTag, type Period } from "@/lib/admin-period";
import type { ScreenshotField } from "@/lib/events/catalogue";
import { getRecordsSince, getUsageEvents } from "@/lib/services/admin-events";

export const SCREENSHOTS_TITLE = "Screenshot imports";

const FIELD_LABELS: Record<ScreenshotField, string> = {
  platform: "Platform",
  amountEarned: "Amount earned",
  tripsCompleted: "Trips",
  date: "Date",
  startTime: "Start time",
  endTime: "End time",
  endOdometer: "End odometer",
};

export default async function ScreenshotsCard({ period }: { period: Period }) {
  const [events, since] = await Promise.all([getUsageEvents(period), getRecordsSince()]);
  const { readable, imports, corrected } = summarizeScreenshots(events);

  return (
    <AdminCard title={SCREENSHOTS_TITLE} icon="list">
      <PeriodTag className="mb-4">{periodTag(period)}</PeriodTag>
      {readable.total + imports === 0 ? (
        <NoUsageRecords since={since} subject="screenshot imports" />
      ) : (
        <>
          <ul className="grid gap-4 text-sm">
            <ShareRow label="Screenshot could be read" share={readable} noun="screenshots" />
          </ul>
          <h3 className="mt-5 mb-3 text-[15px] font-semibold">Changed by the driver</h3>
          {corrected.length === 0 ? (
            <p className="text-sm text-text-secondary">
              {imports === 0 ? "No imports saved yet." : `No fields changed in ${imports.toLocaleString("en-US")} saved imports.`}
            </p>
          ) : (
            <ul className="grid gap-4 text-sm">
              {corrected.map(({ field, share }) => (
                <ShareRow key={field} label={FIELD_LABELS[field]} share={share} noun="saved imports" />
              ))}
            </ul>
          )}
        </>
      )}
      <p className="mt-auto max-w-[75ch] pt-4 text-[13px] text-muted">
        {recordsNote(since, new Date(), period)}
        Fields the AI left empty aren&rsquo;t counted as changed. iOS versions before 1.4 don&rsquo;t
        report changes. {SHARE_NOTE}
      </p>
    </AdminCard>
  );
}
