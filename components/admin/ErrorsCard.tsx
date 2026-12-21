import AdminCard from "@/components/admin/AdminCard";
import { EmptyBox } from "@/components/admin/CardStates";
import ErrorTable from "@/components/admin/ErrorTable";
import Facts from "@/components/admin/Facts";
import { MONTHLY_DAYS } from "@/lib/admin-engagement";
import { getErrorStats } from "@/lib/services/errors";

export const ERRORS_TITLE = "Errors";

const count = (value: number) => value.toLocaleString("en-US");

export default async function ErrorsCard() {
  const errors = await getErrorStats();
  const { stripe, apple } = errors.rejectedWebhooks;

  return (
    <AdminCard title={ERRORS_TITLE} subtitle={`Last ${MONTHLY_DAYS} days (UTC)`} icon="alert">
      <h3 className="mb-3 text-[15px] font-semibold">Most frequent errors</h3>
      {errors.types.length === 0 ? (
        <EmptyBox title="No errors recorded">{`Nothing failed in the last ${MONTHLY_DAYS} days.`}</EmptyBox>
      ) : (
        <div className="overflow-x-auto">
          <ErrorTable types={errors.types} />
        </div>
      )}
      <Facts
        facts={[
          { label: "Errors", detail: `Last ${MONTHLY_DAYS} days`, value: count(errors.last30Days) },
          {
            label: "Errors this week",
            detail: `Last 7 days. ${count(errors.previous7Days)} in the 7 days before`,
            value: count(errors.last7Days),
          },
          {
            label: "Rejected webhooks",
            detail: `${stripe} Stripe, ${apple} App Store. Bad signature, last ${MONTHLY_DAYS} days`,
            value: count(stripe + apple),
          },
        ]}
      />
      <p className="max-w-[75ch] pt-4 text-[13px] text-muted">
        {errors.hiddenTypes > 0 && `Less frequent types not shown: ${count(errors.hiddenTypes)}. `}
        Includes admin, demo, and test accounts, because errors aren&rsquo;t linked to an account.
        Counts are failures, not drivers affected: one retry can add several. Browser and iOS errors
        aren&rsquo;t counted.
      </p>
    </AdminCard>
  );
}
