import { CardSkeleton } from "@/components/admin/CardStates";
import StatCard from "@/components/admin/StatCard";
import { compareActivity, type CompareDays } from "@/lib/admin-compare";
import { MONTHLY_DAYS } from "@/lib/admin-engagement";
import { getEngagementStats, getFirstShiftAt } from "@/lib/services/admin-engagement";

const STATS = [
  {
    key: "monthly",
    title: "Monthly active drivers",
    when: `Logged a shift in the last ${MONTHLY_DAYS} days`,
    icon: "activity",
    span: "col-span-3 max-[67.5em]:col-span-6 max-[42.5em]:col-span-12",
  },
  {
    key: "weekly",
    title: "Weekly active drivers",
    when: "Last 7 days",
    icon: "calendar",
    span: "col-span-3 max-[67.5em]:col-span-6 max-[22em]:col-span-12",
  },
  {
    key: "daily",
    title: "Daily active drivers",
    when: "Last 24 hours",
    icon: "clock",
    span: "col-span-3 max-[67.5em]:col-span-6 max-[22em]:col-span-12",
  },
  {
    key: "shiftsPerActive",
    title: "Shifts per active driver",
    when: `Last ${MONTHLY_DAYS} days`,
    icon: "car",
    span: "col-span-3 max-[67.5em]:col-span-6 max-[42.5em]:col-span-12",
  },
] as const;

const ROW = "grid grid-cols-12 gap-4 max-[42.5em]:gap-3";

export function ActivityStatsSkeleton() {
  return (
    <div className={ROW}>
      {STATS.map(({ key, title, span }) => (
        <div key={key} className={`grid min-w-0 ${span}`}>
          <CardSkeleton title={title} height="h-21" />
        </div>
      ))}
    </div>
  );
}

export default async function ActivityStats({ compareDays }: { compareDays: CompareDays }) {
  const [current, earlier, firstShiftAt] = await Promise.all([
    getEngagementStats(0),
    getEngagementStats(compareDays),
    getFirstShiftAt(),
  ]);

  return (
    <div className={ROW}>
      {STATS.map(({ key, title, when, icon, span }) => {
        const decimals = key === "shiftsPerActive" ? 1 : 0;
        const value = current[key];
        return (
          <StatCard
            key={key}
            title={title}
            when={when}
            icon={icon}
            lead={key === "monthly"}
            className={span}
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
