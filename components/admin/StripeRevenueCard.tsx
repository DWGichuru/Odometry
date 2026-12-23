import AdminCard from "@/components/admin/AdminCard";
import { EmptyBox } from "@/components/admin/CardStates";
import StripeSyncNote from "@/components/admin/StripeSyncNote";
import {
  formatStripeMoney,
  hasStripePayments,
  stripeMonthlyRows,
  stripeStateCopy,
  stripeSyncState,
  type StripeMonthRow,
} from "@/lib/admin-stripe";
import { getStripeFigures } from "@/lib/services/admin-revenue";

export const STRIPE_REVENUE_TITLE = "Stripe revenue by month";

const HEAD = "pb-[11px] pl-4 text-right font-medium first:pl-0 first:text-left";
const CELL = "border-t border-border-light py-[11px] pl-4 text-right whitespace-nowrap";
const MONTH =
  "border-t border-border-light py-[11px] pr-4 text-left font-medium whitespace-nowrap";

const COLUMNS: { label: string; cell: (month: StripeMonthRow) => string }[] = [
  { label: "Charges", cell: (month) => formatStripeMoney(month.charges, month.currency) },
  { label: "Refunds", cell: (month) => formatStripeMoney(month.refunds, month.currency) },
  { label: "Disputes", cell: (month) => formatStripeMoney(month.disputes, month.currency) },
  { label: "Fees", cell: (month) => formatStripeMoney(month.fees, month.currency) },
  { label: "Net", cell: (month) => formatStripeMoney(month.net, month.currency) },
];

function RevenueTable({ months }: { months: StripeMonthRow[] }) {
  const showOther = months.some((month) => month.other !== 0);
  const columns = showOther
    ? [
        ...COLUMNS.slice(0, 4),
        { label: "Other", cell: (month: StripeMonthRow) => formatStripeMoney(month.other, month.currency) },
        COLUMNS[4],
      ]
    : COLUMNS;

  return (
    <div className="mt-5 overflow-x-auto">
      <table className="w-full text-sm tabular-nums">
        <thead>
          <tr className="text-[13px] text-muted">
            <th scope="col" className={HEAD}>Month</th>
            {columns.map(({ label }) => (
              <th key={label} scope="col" className={HEAD}>{label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {months.map((month) => (
            <tr key={`${month.key}-${month.currency}`}>
              <th scope="row" className={MONTH}>
                {month.label}
                {month.partial ? " (so far)" : ""}
                <span className="font-normal text-muted"> · {month.currency}</span>
              </th>
              {columns.map(({ label, cell }) => (
                <td key={label} className={CELL}>{cell(month)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function StripeRevenueCard() {
  const { rows, sync, hasKey } = await getStripeFigures();
  const now = new Date();
  const state = stripeSyncState({
    hasKey,
    sync,
    hasPayments: hasStripePayments(rows),
    now,
  });
  const copy = stripeStateCopy(state, sync);

  if (copy) {
    return (
      <AdminCard title={STRIPE_REVENUE_TITLE} icon="coin">
        <EmptyBox title={copy.title}>{copy.body}</EmptyBox>
      </AdminCard>
    );
  }

  const months = stripeMonthlyRows(rows, now);

  return (
    <AdminCard title={STRIPE_REVENUE_TITLE} icon="coin">
      <StripeSyncNote state={state} sync={sync!} />
      <RevenueTable months={months} />
      <p className="mt-auto max-w-[75ch] pt-4 text-[13px] text-muted">
        Months are in UTC. Net is before payouts to your bank.
      </p>
    </AdminCard>
  );
}
