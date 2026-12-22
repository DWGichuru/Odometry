import AdminCard from "@/components/admin/AdminCard";
import BarChart, { type ChartSeries } from "@/components/admin/BarChart";
import { EmptyBox } from "@/components/admin/CardStates";
import { mrrByMonth } from "@/lib/admin-revenue";
import { summarizeSubscriptions } from "@/lib/admin-subscriptions";
import { getRevenueRows, getSubscriptionSnapshots } from "@/lib/services/admin-revenue";
import { PRO_PRICE_USD } from "@/lib/subscription";

export const MRR_BY_MONTH_TITLE = "Estimated MRR by month";

const SERIES: ChartSeries[] = [
  { key: "stripe", label: "Stripe", color: "series-1" },
  { key: "apple", label: "App Store", color: "series-2" },
];

export default async function MrrByMonthCard() {
  const [{ rows }, snapshots] = await Promise.all([getRevenueRows(), getSubscriptionSnapshots()]);
  const now = new Date();
  const columns = mrrByMonth(snapshots, summarizeSubscriptions(rows, now).paying, now);

  return (
    <AdminCard title={MRR_BY_MONTH_TITLE} subtitle="By provider" icon="bars">
      {columns.length === 0 ? (
        <EmptyBox title="No snapshots yet">Monthly MRR shows after the first daily snapshot.</EmptyBox>
      ) : (
        <>
          <BarChart label={MRR_BY_MONTH_TITLE} series={SERIES} columns={columns} showTotal unit="usd" />
          <p className="mt-auto max-w-[75ch] pt-4 text-[13px] text-muted">
            Payers on each month&rsquo;s last daily snapshot x ${PRO_PRICE_USD}. This month uses
            today&rsquo;s count.
          </p>
        </>
      )}
    </AdminCard>
  );
}
