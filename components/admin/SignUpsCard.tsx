import AdminCard from "@/components/admin/AdminCard";
import BarChart, { type ChartSeries } from "@/components/admin/BarChart";
import { EmptyBox } from "@/components/admin/CardStates";
import PeriodTag from "@/components/admin/PeriodTag";
import { signUpColumns, signUpsTag } from "@/lib/admin-overview";
import type { Period } from "@/lib/admin-period";
import { getSignUpHistory } from "@/lib/services/admin-overview";

export const SIGN_UPS_TITLE = "Sign-ups";

const SERIES: ChartSeries[] = [
  { key: "signUps", label: "Sign-ups", color: "bar-base" },
  { key: "firstShift", label: "First shift within 7 days", color: "bar-strong", inside: true },
];

export default async function SignUpsCard({ period }: { period: Period }) {
  const drivers = await getSignUpHistory();
  const now = new Date();
  const columns = signUpColumns(drivers, now, period);

  return (
    <AdminCard
      title={SIGN_UPS_TITLE}
      subtitle="Accounts created, and how many logged a shift in their first week"
      icon="bars"
    >
      {columns.length === 0 ? (
        <EmptyBox title="No sign-ups yet">Bars appear here after the first account is created.</EmptyBox>
      ) : (
        <>
          <PeriodTag className="mb-4">{signUpsTag(drivers, now, period)}</PeriodTag>
          <BarChart
            label={`Sign-ups per ${period === "all" ? "month" : "week"}`}
            series={SERIES}
            columns={columns}
            showTotal={false}
            extra={[{ key: "share", label: "Share" }]}
            partialLabel="Still in progress"
            pendingLabel="First shift: too early to count"
            dates={period !== "all"}
          />
          <p className="mt-auto max-w-[75ch] pt-4 text-[13px] text-muted">
            The newest accounts have no first-shift figure until they are 7 days old. Deleted
            accounts are gone, so past figures can shrink.
          </p>
        </>
      )}
    </AdminCard>
  );
}
