import type { CSSProperties } from "react";
import AdminCard from "@/components/admin/AdminCard";
import Facts from "@/components/admin/Facts";
import ScrollToHash from "@/components/admin/ScrollToHash";
import { MONTHLY_DAYS } from "@/lib/admin-engagement";
import { formatDay } from "@/lib/admin-format";
import { formatRate, rate } from "@/lib/admin-growth";
import { getActivationStats } from "@/lib/services/admin-activation";
import { getEngagementStats } from "@/lib/services/admin-engagement";
import { getGrowthStats } from "@/lib/services/admin-growth";
import { getAccountHistory } from "@/lib/services/metrics";

export const STANDING_TITLE = "Where accounts stand";

export default async function AccountStandingCard() {
  const [engagement, activation, growth, history] = await Promise.all([
    getEngagementStats(0),
    getActivationStats(),
    getGrowthStats(),
    getAccountHistory(),
  ]);
  const groups = [
    {
      id: "active",
      label: "Active",
      detail: `Logged a shift in the last ${MONTHLY_DAYS} days`,
      count: engagement.monthly,
      color: "bg-series-1",
    },
    {
      id: "dormant",
      label: "Dormant",
      detail: `Logged before, none in ${MONTHLY_DAYS} days`,
      count: engagement.dormant,
      color: "bg-bar-base",
    },
    {
      id: "never-logged",
      label: "Never logged",
      detail: "No shift since signing up",
      count: activation.neverLogged,
      color: "bg-neutral-fill",
    },
  ];
  const total = groups.reduce((sum, { count }) => sum + count, 0);
  const { newThisWeek } = growth;
  const since = history.countingSince && formatDay(history.countingSince);
  const deleted = history.deleted.toLocaleString("en-US");
  const counted = (detail: string) => (since ? detail : "Counting hasn't started");

  return (
    <AdminCard title={STANDING_TITLE} subtitle="Now" icon="people">
      {total > 0 && (
        <div aria-hidden="true" className="mb-2 flex h-7 gap-0.5">
          {groups
            .filter(({ count }) => count > 0)
            .map(({ id, count, color }) => (
              <div
                key={id}
                style={{ "--count": count } as CSSProperties}
                className={`min-w-1 grow-(--count) basis-0 rounded-[4px] ${color}`}
              />
            ))}
        </div>
      )}
      <ul className="text-sm">
        {groups.map(({ id, label, detail, count, color }) => (
          <li key={id} id={id} className="flex scroll-mt-4 items-center gap-2.5 border-border-light py-2.5 not-first:border-t">
            <span aria-hidden="true" className={`size-2.5 flex-none rounded-[3px] ${color}`} />
            <span>
              {label}
              <small className="block text-xs text-muted">{detail}</small>
            </span>
            <b className="ml-auto text-right font-semibold tabular-nums">
              {count.toLocaleString("en-US")}
              {total > 0 && (
                <small className="block text-xs font-normal text-muted">{formatRate(rate(count, total))}</small>
              )}
            </b>
          </li>
        ))}
      </ul>
      <ScrollToHash id="never-logged" />
      <Facts
        facts={[
          {
            label: "New this week",
            detail: `Since ${newThisWeek.since.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })} (UTC)`,
            value: newThisWeek.count.toLocaleString("en-US"),
          },
          {
            label: "Accounts ever created",
            detail: counted(`Not counting deletions before ${since}`),
            value: since && (growth.totalUsers + history.deleted).toLocaleString("en-US"),
          },
          {
            label: "Accounts deleted",
            detail: counted(`Since ${since} (UTC)`),
            value: since && deleted,
          },
          {
            label: "Deleted while paying",
            detail: counted(`Of ${deleted} deleted accounts`),
            value: since && history.deletedWhilePaying.toLocaleString("en-US"),
          },
        ]}
      />
    </AdminCard>
  );
}
