import AdminCard from "@/components/admin/AdminCard";
import Facts from "@/components/admin/Facts";
import NoUsageRecords from "@/components/admin/NoUsageRecords";
import PeriodTag from "@/components/admin/PeriodTag";
import ShareRow, { SHARE_NOTE } from "@/components/admin/ShareRow";
import { recordsNote } from "@/lib/admin-events";
import { periodTag, type Period } from "@/lib/admin-period";
import { summarizeVisitSteps } from "@/lib/admin-visits";
import { getRecordsSince, getUsageEvents } from "@/lib/services/admin-events";

export const VISITS_TITLE = "Website visits";

export default async function VisitsCard({ period }: { period: Period }) {
  const [events, since] = await Promise.all([getUsageEvents(period), getRecordsSince()]);
  const { landing, openedSignUp, createdAccount } = summarizeVisitSteps(events);

  return (
    <AdminCard title={VISITS_TITLE} icon="route">
      <PeriodTag className="mb-4">{periodTag(period)}</PeriodTag>
      {landing + createdAccount.total === 0 ? (
        <NoUsageRecords since={since} subject="website visits" />
      ) : (
        <>
          <ul className="grid gap-4 text-sm">
            <ShareRow label="Went on to the sign-up page" share={openedSignUp} noun="landing page visits" />
            <ShareRow label="Created an account" share={createdAccount} noun="sign-up page visits" />
          </ul>
          <Facts
            facts={[
              { label: "Landing page visits", value: landing.toLocaleString("en-US") },
              {
                label: "Sign-up page visits",
                detail: "From the landing page or a direct link",
                value: createdAccount.total.toLocaleString("en-US"),
              },
            ]}
          />
        </>
      )}
      <p className="mt-auto max-w-[75ch] pt-4 text-[13px] text-muted">
        {recordsNote(since, new Date(), period)}
        These are visits, not people: reloading the page starts a new one. {SHARE_NOTE}
      </p>
    </AdminCard>
  );
}
