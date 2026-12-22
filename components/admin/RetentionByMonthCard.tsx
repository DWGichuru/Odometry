import AdminCard from "@/components/admin/AdminCard";
import BarChart, { type ChartSeries } from "@/components/admin/BarChart";
import { EmptyBox } from "@/components/admin/CardStates";
import { formatDay } from "@/lib/admin-format";
import { DAY_MS } from "@/lib/admin-growth";
import { retentionByMonth, WEEK_4_AGE_DAYS } from "@/lib/admin-overview";
import { getSignUpHistory } from "@/lib/services/admin-overview";

export const RETENTION_BY_MONTH_TITLE = "Week 4 retention";

const SERIES: ChartSeries[] = [{ key: "retained", label: "Logged a shift in week 4", color: "series-1" }];

export default async function RetentionByMonthCard() {
  const drivers = await getSignUpHistory();
  const { columns, tooNew } = retentionByMonth(drivers, new Date());

  if (columns.length === 0) {
    const first = Math.min(...drivers.map((d) => d.signedUpAt.getTime()));
    return (
      <AdminCard title={RETENTION_BY_MONTH_TITLE} subtitle="By sign-up month" icon="calendar">
        {drivers.length === 0 ? (
          <EmptyBox title="No sign-ups yet">Monthly rates show here once accounts are 35 days old.</EmptyBox>
        ) : (
          <EmptyBox title="Too early">
            {`The first result shows on ${formatDay(new Date(first + WEEK_4_AGE_DAYS * DAY_MS))}.`}
          </EmptyBox>
        )}
      </AdminCard>
    );
  }

  return (
    <AdminCard title={RETENTION_BY_MONTH_TITLE} subtitle="By sign-up month" icon="calendar">
      <BarChart
        label="Week 4 retention by sign-up month"
        series={SERIES}
        columns={columns}
        showTotal={false}
        unit="percent"
        extra={[{ key: "accounts", label: "Accounts" }]}
        partialLabel="Some accounts still too new"
      />
      <p className="mt-auto max-w-[75ch] pt-4 text-[13px] text-muted">
        Week 4 is days 28 to 34 after signing up.
        {tooNew && ` ${tooNew} accounts are too new to measure.`}
      </p>
    </AdminCard>
  );
}
