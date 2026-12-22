import AdminCard from "@/components/admin/AdminCard";
import BarChart, { type ChartSeries } from "@/components/admin/BarChart";
import { EmptyBox } from "@/components/admin/CardStates";
import { gainedLostByMonth } from "@/lib/admin-revenue";
import { getSubscriptionCounters } from "@/lib/services/admin-revenue";

export const GAINED_LOST_TITLE = "Subscribers gained and lost";

const SERIES: ChartSeries[] = [
  { key: "subscribed", label: "Subscribed", color: "series-1" },
  { key: "canceled", label: "Canceled", color: "loss", below: true },
];

export default async function GainedLostCard() {
  const columns = gainedLostByMonth(await getSubscriptionCounters(), new Date());

  return (
    <AdminCard title={GAINED_LOST_TITLE} subtitle="By month" icon="bars">
      {columns.length === 0 ? (
        <EmptyBox title="No subscribers yet">
          Monthly bars appear here after the first driver subscribes.
        </EmptyBox>
      ) : (
        <>
          <BarChart
            label={GAINED_LOST_TITLE}
            series={SERIES}
            columns={columns}
            showTotal
            totalLabel="Net"
            signedTotal
          />
          <p className="mt-auto max-w-[75ch] pt-4 text-[13px] text-muted">
            By the UTC month each change was processed. A deleted account counts as canceled.
          </p>
        </>
      )}
    </AdminCard>
  );
}
