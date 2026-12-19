import AdminCard from "@/components/admin/AdminCard";
import { EmptyBox } from "@/components/admin/CardStates";
import RetentionTable from "@/components/admin/RetentionTable";
import { COHORT_MONTHS } from "@/lib/admin-retention";
import { getRetentionCohorts } from "@/lib/services/admin-retention";

export const RETENTION_TITLE = "Retention by sign-up month";

export default async function RetentionCard() {
  const cohorts = await getRetentionCohorts();

  return (
    <AdminCard title={RETENTION_TITLE} subtitle={`Last ${COHORT_MONTHS} months (UTC)`} icon="calendar">
      {cohorts.length === 0 ? (
        <EmptyBox title={`No sign-ups in the last ${COHORT_MONTHS} months`}>
          Each sign-up month gets a row here.
        </EmptyBox>
      ) : (
        <>
          <RetentionTable cohorts={cohorts} />
          <p className="mt-4 max-w-[75ch] text-[13px] text-muted">
            Share of accounts that logged a shift in that week after signing up. Week 1 is days 7
            to 13. Deleted accounts are missing, so rates can read high.
          </p>
        </>
      )}
    </AdminCard>
  );
}
