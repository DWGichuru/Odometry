import AdminCard from "@/components/admin/AdminCard";
import BarChart, { type ChartSeries } from "@/components/admin/BarChart";
import { EmptyBox } from "@/components/admin/CardStates";
import { countByMonth } from "@/lib/admin-chart";
import { getUsageShifts } from "@/lib/services/admin-usage";
import { EntrySource } from "@/types/shift";

export const SHIFTS_BY_MONTH_TITLE = "Shifts logged by month";

const SERIES: ChartSeries[] = [
  { key: EntrySource.ODOMETER, label: "Odometer", color: "series-1" },
  { key: EntrySource.SCREENSHOT, label: "Screenshot", color: "series-2" },
  { key: EntrySource.MANUAL, label: "Manual", color: "series-3" },
];

export default async function ShiftsByMonthCard() {
  const shifts = await getUsageShifts();
  const columns = countByMonth(
    shifts,
    SERIES.map((s) => s.key),
    (shift) => shift.entrySource,
    new Date(),
  );

  return (
    <AdminCard title={SHIFTS_BY_MONTH_TITLE} subtitle="By the day a shift was logged" icon="bars">
      {columns.length === 0 ? (
        <EmptyBox title="No shifts yet">Monthly counts show once drivers log shifts.</EmptyBox>
      ) : (
        <BarChart label={SHIFTS_BY_MONTH_TITLE} series={SERIES} columns={columns} showTotal />
      )}
    </AdminCard>
  );
}
