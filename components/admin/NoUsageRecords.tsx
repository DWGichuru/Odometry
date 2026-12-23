import { EmptyBox } from "@/components/admin/CardStates";
import { formatDay } from "@/lib/admin-format";
import { eventsEnabled } from "@/lib/events/track";

interface NoUsageRecordsProps {
  /** The oldest usage record, or null when there are none. */
  since: Date | null;
  /** What this card would show, such as "website visits". */
  subject: string;
}

export default function NoUsageRecords({ since, subject }: NoUsageRecordsProps) {
  if (since) {
    return (
      <EmptyBox title={`No ${subject} in this period`}>
        {`Usage records go back to ${formatDay(since)} (UTC).`}
      </EmptyBox>
    );
  }
  return eventsEnabled() ? (
    <EmptyBox title="No usage records yet">Recording is on. Figures appear after the first visit.</EmptyBox>
  ) : (
    <EmptyBox title="Recording is off">
      Nothing is recorded until EVENTS_ENABLED is set to true in production.
    </EmptyBox>
  );
}
