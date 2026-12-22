import AdminCard from "@/components/admin/AdminCard";
import PeriodTag from "@/components/admin/PeriodTag";
import { ChangePill } from "@/components/admin/StatCard";
import { TRIAL_TAGS } from "@/components/admin/TrialToPaidCard";
import { trialToPaidStat } from "@/lib/admin-overview";
import type { Period } from "@/lib/admin-period";
import { getRevenueRows } from "@/lib/services/admin-revenue";

export const TRIAL_TO_PAID_STAT_TITLE = "Trial to paid";

/** The Revenue tab's Trial to paid, as one figure for the Overview. */
export default async function TrialToPaidStat({ period }: { period: Period }) {
  const { rows } = await getRevenueRows();
  const { value, emptyLabel = "No data yet", comparison } = trialToPaidStat(rows, new Date(), period);

  return (
    <AdminCard title={TRIAL_TO_PAID_STAT_TITLE} icon="target">
      <PeriodTag className="mb-3">{TRIAL_TAGS[period]}</PeriodTag>
      <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[30px] leading-[1.15] font-semibold tracking-[-0.035em] max-[42.5em]:text-[26px]">
        {value ?? <span className="text-[22px] tracking-[-0.02em] text-text-secondary">{emptyLabel}</span>}
        {comparison.change && <ChangePill change={comparison.change} />}
      </p>
      <p className="mt-auto pt-2 text-[13px] text-muted">{comparison.detail}</p>
    </AdminCard>
  );
}
