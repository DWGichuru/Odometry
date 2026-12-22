import AdminCard from "@/components/admin/AdminCard";
import Facts from "@/components/admin/Facts";
import Gauge from "@/components/admin/Gauge";
import PeriodTag from "@/components/admin/PeriodTag";
import { ChangePill } from "@/components/admin/StatCard";
import type { Period } from "@/lib/admin-period";
import { trialToPaid } from "@/lib/admin-revenue";
import { getRevenueRows } from "@/lib/services/admin-revenue";

export const TRIAL_TO_PAID_TITLE = "Trial to paid";

export const TRIAL_TAGS: Record<Period, string> = {
  "30": "Trials that ended: last 30 days",
  "90": "Trials that ended: last 90 days",
  all: "Trials that ended: all time",
};
const count = (value: number) => value.toLocaleString("en-US");

export default async function TrialToPaidCard({ period }: { period: Period }) {
  const { rows } = await getRevenueRows();
  const result = trialToPaid(rows, new Date(), period);

  return (
    <AdminCard title={TRIAL_TO_PAID_TITLE} icon="flag">
      <PeriodTag className="mb-4">{TRIAL_TAGS[period]}</PeriodTag>
      <Gauge share={result.rate} caption="subscribed" emptyLabel="None" />
      {result.comparison && (
        <p className="mt-3 flex flex-wrap items-center justify-center gap-2 text-sm text-muted">
          {result.comparison.change && <ChangePill change={result.comparison.change} />}
          {result.comparison.detail}
        </p>
      )}
      <Facts
        facts={[
          { label: "Trials that ended", value: count(result.ended) },
          { label: "Subscribed at some point", value: count(result.subscribed) },
          { label: "Never subscribed", value: count(result.ended - result.subscribed) },
        ]}
      />
    </AdminCard>
  );
}
