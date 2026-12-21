import type { CurrencyTotal } from "@/lib/admin-totals";
import { formatMoney } from "@/lib/currency";

const HEAD = "pb-[11px] pl-4 text-right font-medium first:pl-0 first:text-left";
const CELL = "border-t border-border-light py-[11px] pl-4 text-right whitespace-nowrap";

export default function CurrencyTable({ totals }: { totals: CurrencyTotal[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm tabular-nums">
        <thead>
          <tr className="text-[13px] text-muted">
            <th scope="col" className={HEAD}>Currency</th>
            <th scope="col" className={HEAD}>Drivers</th>
            <th scope="col" className={HEAD}>Shifts</th>
            <th scope="col" className={HEAD}>Earned</th>
          </tr>
        </thead>
        <tbody>
          {totals.map((total) => (
            <tr key={total.currency}>
              <th scope="row" className="border-t border-border-light py-[11px] text-left font-medium">
                {total.currency}
              </th>
              <td className={CELL}>{total.drivers.toLocaleString("en-US")}</td>
              <td className={CELL}>{total.shifts.toLocaleString("en-US")}</td>
              <td className={CELL}>
                {total.amountEarned === null ? (
                  <span className="text-muted">Hidden</span>
                ) : (
                  <span className="font-semibold">{formatMoney(total.amountEarned, total.currency)}</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
