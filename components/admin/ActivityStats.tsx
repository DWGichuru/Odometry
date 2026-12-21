import StatCard from "@/components/admin/StatCard";
import { STAT_ROW, STAT_SPANS, StatRowSkeleton } from "@/components/admin/StatRow";
import { compareActivity, type CompareDays } from "@/lib/admin-compare";
import { MONTHLY_DAYS } from "@/lib/admin-engagement";
import { getEngagementStats, getFirstShiftAt } from "@/lib/services/admin-engagement";

const STATS = [
  {
    key: "monthly",
    title: "Monthly active drivers",
    when: `Logged a shift in the last ${MONTHLY_DAYS} days`,
    icon: "activity",
  },
  {
    key: "weekly",
    title: "Weekly active drivers",
    when: "Last 7 days",
    icon: "calendar",
  },
  {
    key: "daily",
    title: "Daily active drivers",
    when: "Last 24 hours",
    icon: "clock",
  },
  {
    key: "shiftsPerActive",
    title: "Shifts per active driver",
    when: `Last ${MONTHLY_DAYS} days`,
    icon: "car",
  },
] as const;

export function ActivityStatsSkeleton() {
  return <StatRowSkeleton titles={STATS.map((stat) => stat.title)} />;
}

export default async function ActivityStats({ compareDays }: { compareDays: CompareDays }) {
  const [current, earlier, firstShiftAt] = await Promise.all([
    getEngagementStats(0),
    getEngagementStats(compareDays),
    getFirstShiftAt(),
  ]);

  return (
    <div className={STAT_ROW}>
      {STATS.map(({ key, title, when, icon }, i) => {
        const decimals = key === "shiftsPerActive" ? 1 : 0;
        const value = current[key];
        return (
          <StatCard
            key={key}
            title={title}
            when={when}
            icon={icon}
            lead={key === "monthly"}
            className={STAT_SPANS[i]}
            value={
              value?.toLocaleString("en-US", {
                minimumFractionDigits: decimals,
                maximumFractionDigits: decimals,
              }) ?? null
            }
            comparison={compareActivity(
              value,
              earlier[key],
              { earlier, firstShiftAt, compareDays },
              decimals,
            )}
          />
        );
      })}
    </div>
  );
}
