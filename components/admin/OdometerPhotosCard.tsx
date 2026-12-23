import AdminCard from "@/components/admin/AdminCard";
import Facts from "@/components/admin/Facts";
import NoUsageRecords from "@/components/admin/NoUsageRecords";
import PeriodTag from "@/components/admin/PeriodTag";
import ShareRow, { SHARE_NOTE } from "@/components/admin/ShareRow";
import { CAPTURE_MINUTES, summarizeOdometer } from "@/lib/admin-app-use";
import { recordsNote } from "@/lib/admin-events";
import { periodTag, type Period } from "@/lib/admin-period";
import { getRecordsSince, getUsageEvents } from "@/lib/services/admin-events";

export const ODOMETER_TITLE = "Odometer photos";

export default async function OdometerPhotosCard({ period }: { period: Period }) {
  const [events, since] = await Promise.all([getUsageEvents(period), getRecordsSince()]);
  const now = new Date();
  const quality = summarizeOdometer(events, now);
  const { completed, cameraFailed, readable, lowConfidence, corrected, cancelled, discarded, retakes } = quality;
  const total = cameraFailed.total + readable.total + cancelled.total + discarded.total;

  return (
    <AdminCard title={ODOMETER_TITLE} icon="camera">
      <PeriodTag className="mb-4">{periodTag(period)}</PeriodTag>
      {total === 0 ? (
        <NoUsageRecords since={since} subject="odometer photos" />
      ) : (
        <>
          <ul className="grid gap-4 text-sm">
            <ShareRow label="Finished after opening the camera" share={completed} noun="openings" />
            <ShareRow label="Camera didn't start" share={cameraFailed} noun="openings" />
            <ShareRow label="Photo could be read" share={readable} noun="photos" />
            <ShareRow label="Low confidence" share={lowConfidence} noun="readings" />
            <ShareRow label="Changed by the driver" share={corrected} noun="confirmed readings" />
            <ShareRow label="Shift cancelled" share={cancelled} noun="started" />
            <ShareRow label="Shift discarded" share={discarded} noun="ended" />
          </ul>
          <Facts facts={[{ label: "Photos retaken", value: retakes.toLocaleString("en-US") }]} />
        </>
      )}
      <p className="mt-auto max-w-[75ch] pt-4 text-[13px] text-muted">
        {recordsNote(since, now, period)}
        Finished means the shift started or ended within {CAPTURE_MINUTES} minutes, by photo or by
        typing. {SHARE_NOTE}
      </p>
    </AdminCard>
  );
}
