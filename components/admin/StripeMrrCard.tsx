import AdminCard from "@/components/admin/AdminCard";
import { EmptyBox } from "@/components/admin/CardStates";
import Facts, { type Fact } from "@/components/admin/Facts";
import StripeSyncNote from "@/components/admin/StripeSyncNote";
import { formatPercent } from "@/lib/admin-chart";
import { periodTag, type Period } from "@/lib/admin-period";
import { formatDay } from "@/lib/admin-format";
import {
  formatStripeMoney,
  hasStripePayments,
  stripeCheckoutAbandonment,
  stripeMrr,
  stripePayers,
  stripeStateCopy,
  stripeSyncState,
} from "@/lib/admin-stripe";
import { getStripeFigures } from "@/lib/services/admin-revenue";

export const STRIPE_MRR_TITLE = "Stripe MRR and checkouts";

const count = (value: number) => value.toLocaleString("en-US");

export default async function StripeMrrCard({ period }: { period: Period }) {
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
      <AdminCard title={STRIPE_MRR_TITLE} icon="card">
        <EmptyBox title={copy.title}>{copy.body}</EmptyBox>
      </AdminCard>
    );
  }

  const mrr = stripeMrr(rows);
  const snapshot = mrr.snapshotDay ? `Snapshot ${formatDay(mrr.snapshotDay)}` : undefined;
  const currencies = Object.entries(mrr.byCurrency);
  const mrrFacts: Fact[] =
    currencies.length === 0
      ? [{ label: "MRR after discounts", detail: snapshot, value: formatStripeMoney(0, "USD") }]
      : currencies.map(([currency, value]) => ({
          label: `MRR after discounts (${currency})`,
          detail: snapshot,
          value: formatStripeMoney(value, currency),
        }));

  const payers = stripePayers(rows);
  const checkouts = stripeCheckoutAbandonment(rows, now, period);

  return (
    <AdminCard title={STRIPE_MRR_TITLE} icon="card">
      <StripeSyncNote state={state} sync={sync!} />
      <Facts
        facts={[
          ...mrrFacts,
          {
            label: "Paying customers",
            detail: "Includes internal accounts",
            value: payers === null ? null : count(payers),
          },
          {
            label: "Checkouts abandoned",
            tag: periodTag(period),
            detail:
              checkouts.total > 0
                ? `${count(checkouts.expired)} of ${count(checkouts.total)} checkouts expired`
                : undefined,
            value: checkouts.rate === null ? "None yet" : formatPercent(checkouts.rate),
          },
        ]}
      />
      <p className="mt-auto max-w-[75ch] pt-4 text-[13px] text-muted">
        MRR is from Stripe&rsquo;s current subscriptions after recurring discounts. Checkouts
        count attempts, not drivers.
      </p>
    </AdminCard>
  );
}
