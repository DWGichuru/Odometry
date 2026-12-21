import AdminCard from "@/components/admin/AdminCard";
import { EmptyBox } from "@/components/admin/CardStates";
import CurrencyTable from "@/components/admin/CurrencyTable";
import { MIN_DRIVERS_FOR_EARNINGS } from "@/lib/admin-totals";
import { getDriverTotals } from "@/lib/services/admin-totals";

export const CURRENCY_TITLE = "Earnings by currency";

export default async function CurrencyCard() {
  const { byCurrency } = await getDriverTotals();

  return (
    <AdminCard title={CURRENCY_TITLE} subtitle="All time" icon="coin">
      {byCurrency.length === 0 ? (
        <EmptyBox title="No shifts logged yet">Earnings show here by currency once drivers log shifts.</EmptyBox>
      ) : (
        <CurrencyTable totals={byCurrency} />
      )}
      <p className="mt-auto max-w-[75ch] pt-4 text-[13px] text-muted">
        Uses each driver&rsquo;s current currency. Changing it moves past earnings too, without
        converting them. Amounts are hidden for currencies with fewer than {MIN_DRIVERS_FOR_EARNINGS}{" "}
        drivers.
      </p>
    </AdminCard>
  );
}
