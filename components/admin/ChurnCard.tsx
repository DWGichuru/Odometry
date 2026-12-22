import AdminCard from "@/components/admin/AdminCard";
import { EmptyBox } from "@/components/admin/CardStates";
import Facts from "@/components/admin/Facts";
import {
  churnByMonth,
  formatChurn,
  lastFullMonthChurn,
  recoverySummary,
  type ChurnMonth,
} from "@/lib/admin-churn";
import { renewalOff } from "@/lib/admin-revenue";
import {
  getSubscriptionCounters,
  getSubscriptionEvents,
  getSubscriptionSnapshots,
} from "@/lib/services/admin-revenue";

export const CHURN_TITLE = "Churn and recovery";

const HEAD = "pb-[11px] pl-4 text-right font-medium first:pl-0 first:text-left";
const CELL = "border-t border-border-light py-[11px] pl-4 text-right whitespace-nowrap";

const count = (value: number) => value.toLocaleString("en-US");

const COLUMNS: { label: string; cell: (month: ChurnMonth) => string }[] = [
  { label: "Payers at start", cell: (m) => (m.payersAtStart === null ? "No snapshot" : count(m.payersAtStart)) },
  { label: "Ended", cell: (m) => count(m.ended) },
  { label: "Driver canceled", cell: (m) => count(m.driverCanceled) },
  { label: "Payment failed", cell: (m) => count(m.paymentFailed) },
  { label: "Other", cell: (m) => count(m.other) },
  { label: "Deleted account", cell: (m) => count(m.accountDeleted) },
  { label: "Churn", cell: formatChurn },
  { label: "Failed payments", cell: (m) => count(m.failedPayments) },
  { label: "Recovered", cell: (m) => count(m.recovered) },
];

function ChurnTable({ months }: { months: ChurnMonth[] }) {
  return (
    <div className="mt-5 overflow-x-auto">
      <table className="w-full text-sm tabular-nums">
        <thead>
          <tr className="text-[13px] text-muted">
            <th scope="col" className={HEAD}>Month</th>
            {COLUMNS.map(({ label }) => (
              <th key={label} scope="col" className={HEAD}>{label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {months.map((month) => (
            <tr key={month.label}>
              <th scope="row" className="border-t border-border-light py-[11px] text-left font-medium whitespace-nowrap">
                {month.partial ? `${month.label} (so far)` : month.label}
              </th>
              {COLUMNS.map(({ label, cell }) => (
                <td key={label} className={CELL}>{cell(month)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function ChurnCard() {
  const [counters, snapshots, events] = await Promise.all([
    getSubscriptionCounters(),
    getSubscriptionSnapshots(),
    getSubscriptionEvents(),
  ]);
  const months = churnByMonth(counters, snapshots, new Date());

  if (months.length === 0) {
    return (
      <AdminCard title={CHURN_TITLE} icon="activity">
        <EmptyBox title="No subscribers yet">Monthly churn shows here after the first driver subscribes.</EmptyBox>
      </AdminCard>
    );
  }

  return (
    <AdminCard title={CHURN_TITLE} subtitle="By month (UTC)" icon="activity">
      <Facts
        facts={[
          { label: "Churn last full month", detail: "Subscriptions ended over payers at its start", value: lastFullMonthChurn(months) },
          { label: "Failed payments recovered", value: recoverySummary(months) },
          {
            label: "Renewal turned off",
            detail: "Still paying until their period ends",
            value: count(renewalOff(events, new Date())),
          },
        ]}
      />
      <ChurnTable months={months} />
      <p className="mt-auto max-w-[75ch] pt-4 text-[13px] text-muted">
        Ended includes deleted accounts. Payers kept leaves them out.
      </p>
    </AdminCard>
  );
}
