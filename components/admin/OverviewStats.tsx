import { KEPT_TAGS } from "@/components/admin/RevenueStats";
import StatCard from "@/components/admin/StatCard";
import { STAT_ROW, STAT_SPANS, StatRowSkeleton } from "@/components/admin/StatRow";
import { newAccounts, week4Retention } from "@/lib/admin-overview";
import type { Period } from "@/lib/admin-period";
import {
  comparePayers,
  formatUsd,
  payersKept,
  payersKeptAllTime,
  summarizeSubscribers,
} from "@/lib/admin-revenue";
import { summarizeSubscriptions } from "@/lib/admin-subscriptions";
import { getSignUpHistory } from "@/lib/services/admin-overview";
import {
  getRevenueRows,
  getSubscriptionEvents,
  getSubscriptionSnapshots,
} from "@/lib/services/admin-revenue";

const TITLES = ["New accounts", "Week 4 retention", "Paying drivers", "Payers kept"] as const;

const count = (value: number) => value.toLocaleString("en-US");

export function OverviewStatsSkeleton() {
  return <StatRowSkeleton titles={TITLES} />;
}

export default async function OverviewStats({ period }: { period: Period }) {
  const [drivers, { rows }, snapshots, events] = await Promise.all([
    getSignUpHistory(),
    getRevenueRows(),
    getSubscriptionSnapshots(),
    getSubscriptionEvents(),
  ]);
  const now = new Date();
  const accounts = newAccounts(drivers.map((d) => d.signedUpAt), now, period);
  const retention = week4Retention(drivers, now, period);
  const stats = summarizeSubscriptions(rows, now);
  const kept =
    period === "all" ? payersKeptAllTime(summarizeSubscribers(rows, now)) : payersKept(events, now, period);
  const [accountsTitle, retentionTitle, payingTitle, keptTitle] = TITLES;

  return (
    <div className={STAT_ROW}>
      <StatCard
        title={accountsTitle}
        when={accounts.tag}
        tagged
        icon="people"
        lead
        className={STAT_SPANS[0]}
        value={accounts.value}
        comparison={accounts.comparison}
      />
      <StatCard
        title={retentionTitle}
        when={retention.tag}
        tagged
        icon="calendar"
        className={STAT_SPANS[1]}
        value={retention.value}
        emptyLabel={retention.emptyLabel}
        comparison={retention.comparison}
        note={retention.note}
      />
      <StatCard
        title={payingTitle}
        when="Now"
        icon="card"
        className={STAT_SPANS[2]}
        value={count(stats.paying.total)}
        comparison={comparePayers(stats.paying, snapshots, now, period, "count")}
        note={
          stats.paying.total > 0
            ? `${formatUsd(stats.estimatedMrrUsd)} estimated MRR`
            : stats.trials > 0
              ? `${count(stats.trials)} ${stats.trials === 1 ? "driver is" : "drivers are"} in their free month`
              : undefined
        }
      />
      <StatCard
        title={keptTitle}
        when={KEPT_TAGS[period]}
        tagged
        icon="activity"
        className={STAT_SPANS[3]}
        value={kept.rate === null ? null : `${Math.round(kept.rate * 100)}%`}
        comparison={{ change: kept.change, detail: kept.lines[0] }}
        note={kept.lines[1]}
      />
    </div>
  );
}
