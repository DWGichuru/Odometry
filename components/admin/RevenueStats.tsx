import StatCard from "@/components/admin/StatCard";
import { STAT_ROW, STAT_SPANS, StatRowSkeleton } from "@/components/admin/StatRow";
import type { Period } from "@/lib/admin-period";
import {
  comparePayers,
  formatUsd,
  payersKept,
  payersKeptAllTime,
  summarizeSubscribers,
} from "@/lib/admin-revenue";
import { ENDING_SOON_DAYS, summarizeSubscriptions } from "@/lib/admin-subscriptions";
import {
  getRevenueRows,
  getSubscriptionEvents,
  getSubscriptionSnapshots,
} from "@/lib/services/admin-revenue";
import { PRO_PRICE_USD } from "@/lib/subscription";

const TITLES = ["Estimated MRR", "Paying drivers", "Payers kept", "Active trials"] as const;
export const KEPT_TAGS: Record<Period, string> = {
  "30": "Paying 30 days ago",
  "90": "Paying 90 days ago",
  all: "All subscribers",
};

const count = (value: number) => value.toLocaleString("en-US");

export function RevenueStatsSkeleton() {
  return <StatRowSkeleton titles={TITLES} />;
}

export default async function RevenueStats({ period }: { period: Period }) {
  const [{ rows }, snapshots, events] = await Promise.all([
    getRevenueRows(),
    getSubscriptionSnapshots(),
    getSubscriptionEvents(),
  ]);
  const now = new Date();
  const stats = summarizeSubscriptions(rows, now);
  const paying = stats.paying;
  const kept =
    period === "all" ? payersKeptAllTime(summarizeSubscribers(rows, now)) : payersKept(events, now, period);
  const [mrrTitle, payingTitle, keptTitle, trialsTitle] = TITLES;

  return (
    <div className={STAT_ROW}>
      <StatCard
        title={mrrTitle}
        when={`Now, ${count(paying.total)} payers x $${PRO_PRICE_USD}`}
        icon="coin"
        lead
        className={STAT_SPANS[0]}
        value={formatUsd(stats.estimatedMrrUsd)}
        comparison={comparePayers(paying, snapshots, now, period, "usd")}
      />
      <StatCard
        title={payingTitle}
        when="Now"
        icon="card"
        className={STAT_SPANS[1]}
        value={count(paying.total)}
        comparison={comparePayers(paying, snapshots, now, period, "count")}
      />
      <StatCard
        title={keptTitle}
        when={KEPT_TAGS[period]}
        tagged
        icon="activity"
        className={STAT_SPANS[2]}
        value={kept.rate === null ? null : `${Math.round(kept.rate * 100)}%`}
        comparison={{ change: kept.change, detail: kept.lines[0] }}
        note={kept.lines[1]}
      />
      <StatCard
        title={trialsTitle}
        when="Now"
        icon="clock"
        className={STAT_SPANS[3]}
        value={count(stats.trials)}
        comparison={{
          change: null,
          detail: `${count(stats.trialsEndingSoon)} end within ${ENDING_SOON_DAYS} days`,
        }}
      />
    </div>
  );
}
