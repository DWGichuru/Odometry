import type { CurrencyTotal } from "@/lib/admin-totals";
import { formatMoney } from "@/lib/currency";

interface CurrencyTableProps {
  totals: CurrencyTotal[];
}

export default function CurrencyTable({ totals }: CurrencyTableProps) {
  if (totals.length === 0) {
    return <p className="text-[13px] text-muted">No shifts logged yet.</p>;
  }

  return (
    <table className="w-full text-[13px]">
      <thead>
        <tr className="text-left text-xs text-muted">
          <th scope="col" className="pb-2 font-medium">Currency</th>
          <th scope="col" className="pb-2 text-right font-medium">Drivers</th>
          <th scope="col" className="pb-2 text-right font-medium">Shifts</th>
          <th scope="col" className="pb-2 text-right font-medium">Earned</th>
        </tr>
      </thead>
      <tbody>
        {totals.map((total) => (
          <tr key={total.currency} className="border-t border-border">
            <th scope="row" className="py-2 text-left font-medium">{total.currency}</th>
            <td className="py-2 text-right tabular-nums">{total.drivers.toLocaleString("en-US")}</td>
            <td className="py-2 text-right tabular-nums">{total.shifts.toLocaleString("en-US")}</td>
            <td className="py-2 text-right tabular-nums">
              {total.amountEarned === null ? (
                <span className="text-muted">Hidden</span>
              ) : (
                <span className="font-semibold">
                  {formatMoney(total.amountEarned, total.currency)}
                </span>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
