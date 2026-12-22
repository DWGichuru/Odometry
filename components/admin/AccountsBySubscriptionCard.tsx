import AdminCard from "@/components/admin/AdminCard";
import Facts from "@/components/admin/Facts";
import MeterRow from "@/components/admin/MeterRow";
import ScrollToHash from "@/components/admin/ScrollToHash";
import { accountsBySubscription, formatShare } from "@/lib/admin-revenue";
import { getRevenueRows } from "@/lib/services/admin-revenue";
import { LIFETIME_FREE_CAP } from "@/lib/subscription";

export const ACCOUNTS_TITLE = "Accounts by subscription";

const count = (value: number) => value.toLocaleString("en-US");

export default async function AccountsBySubscriptionCard() {
  const { rows, lifetimeSlotsUsed } = await getRevenueRows();
  const accounts = accountsBySubscription(rows, new Date());

  return (
    <AdminCard
      title={ACCOUNTS_TITLE}
      subtitle={`Share of all ${count(accounts.total)} accounts, now`}
      icon="grid"
    >
      <ul className="grid gap-4 text-sm">
        {accounts.rows.map((row) => (
          <MeterRow
            key={row.state}
            id={row.state === "trial" ? "trials" : undefined}
            label={row.label}
            detail={row.detail ?? undefined}
            value={count(row.count)}
            valueNote={formatShare(row.share)}
            share={row.share ?? 0}
            fill="bg-series-1"
          />
        ))}
      </ul>
      <ScrollToHash id="trials" />
      <Facts
        facts={[
          {
            label: "Lifetime-free slots used",
            detail: "Includes internal accounts",
            value: `${lifetimeSlotsUsed} of ${LIFETIME_FREE_CAP}`,
          },
        ]}
      />
    </AdminCard>
  );
}
