import AdminCard from "@/components/admin/AdminCard";
import Facts from "@/components/admin/Facts";
import NoUsageRecords from "@/components/admin/NoUsageRecords";
import PeriodTag from "@/components/admin/PeriodTag";
import ShareRow, { SHARE_NOTE } from "@/components/admin/ShareRow";
import { CHECKOUT_HOURS, summarizeCheckouts } from "@/lib/admin-checkout";
import { eventsNamed, recordsNote } from "@/lib/admin-events";
import { periodTag, type Period } from "@/lib/admin-period";
import { getActivations, getRecordsSince, getUsageEvents } from "@/lib/services/admin-events";

export const CHECKOUTS_TITLE = "Checkouts";

const count = (value: number) => value.toLocaleString("en-US");

export default async function CheckoutsCard({ period }: { period: Period }) {
  const [events, since, activations] = await Promise.all([
    getUsageEvents(period),
    getRecordsSince(),
    getActivations(period),
  ]);
  const now = new Date();
  const starts = eventsNamed(events, "checkout_started");
  const { unfinished, pending } = summarizeCheckouts(starts, activations, now);
  const cameBack = eventsNamed(events, "checkout_returned").filter(({ props }) => props.result === "canceled");

  return (
    <AdminCard title={CHECKOUTS_TITLE} subtitle="Stripe checkout on the web" icon="card">
      <PeriodTag className="mb-4">{periodTag(period)}</PeriodTag>
      {starts.length === 0 ? (
        <NoUsageRecords since={since} subject="checkouts" />
      ) : (
        <>
          <ul className="grid gap-4 text-sm">
            <ShareRow label="Not finished" share={unfinished} noun="checkouts" />
          </ul>
          <Facts
            facts={[
              { label: "Checkouts started", value: count(starts.length) },
              {
                label: "Started too recently to tell",
                detail: `Last ${CHECKOUT_HOURS} hours`,
                value: count(pending),
              },
              {
                label: "Used Stripe's back link",
                detail: "Closing the tab isn't recorded",
                value: count(cameBack.length),
              },
            ]}
          />
        </>
      )}
      <p className="mt-auto max-w-[75ch] pt-4 text-[13px] text-muted">
        {recordsNote(since, now, period)}
        Not finished means no subscription started within {CHECKOUT_HOURS}{" "}hours. App Store purchases
        don&rsquo;t go through this checkout. {SHARE_NOTE}
      </p>
    </AdminCard>
  );
}
