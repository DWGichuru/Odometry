import AdminCard from "@/components/admin/AdminCard";
import Facts from "@/components/admin/Facts";
import MeterRow from "@/components/admin/MeterRow";
import ScrollToHash from "@/components/admin/ScrollToHash";
import { STUCK_SESSION_HOURS } from "@/lib/admin-feature-use";
import { formatRate } from "@/lib/admin-growth";
import { periodTag, type Period } from "@/lib/admin-period";
import { MIN_SHIFTS, MONTHLY_CAP } from "@/lib/insight-limits";
import { getFeatureUseStats } from "@/lib/services/admin-feature-use";

export const INSIGHTS_TITLE = "AI insights";
export const UNFINISHED_TITLE = "Unfinished shifts";

const count = (value: number) => value.toLocaleString("en-US");

/** The AI insights and Unfinished shifts cards, stacked, since one query feeds both. */
export default async function InsightsColumn({ period }: { period: Period }) {
  const { insights, sessions } = await getFeatureUseStats();
  const { used, eligible, rate } = insights.users;
  const unfinished = [
    {
      label: "Never ended",
      detail: `Started by odometer over ${STUCK_SESSION_HOURS} hours ago and still open`,
      value: sessions.neverEnded,
    },
    {
      label: "Never saved",
      detail: `Ended over ${STUCK_SESSION_HOURS} hours ago, waiting for review`,
      value: sessions.neverSaved,
    },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-4 max-[42.5em]:gap-3">
      <AdminCard title={INSIGHTS_TITLE} icon="bulb">
        {eligible === 0 ? (
          <p className="text-sm text-text-secondary">
            No drivers can use insights yet. They need {MIN_SHIFTS} or more shifts.
          </p>
        ) : (
          <ul className="grid text-sm">
            <MeterRow
              label="Eligible drivers who used insights"
              detail={`${count(used)} of ${count(eligible)} with ${MIN_SHIFTS} or more shifts`}
              value={formatRate(rate)}
              share={rate ?? 0}
              fill="bg-series-1"
            />
          </ul>
        )}
        <Facts
          facts={[
            { label: "Insights created", tag: periodTag(period), value: count(insights.created[period]) },
            {
              label: `Drivers at the limit of ${MONTHLY_CAP}`,
              detail: "This month (UTC)",
              value: count(insights.atMonthlyLimit),
            },
          ]}
        />
      </AdminCard>
      <div className="grid flex-1">
        <AdminCard title={UNFINISHED_TITLE} subtitle="Now" icon="flag">
          <ul id="unfinished" className="scroll-mt-4 text-sm">
            {unfinished.map(({ label, detail, value }) => (
              <li key={label} className="flex items-center gap-2.5 border-border-light py-2.5 [&+&]:border-t">
                <span>
                  {label}
                  <small className="block text-xs text-muted">{detail}</small>
                </span>
                <b className="ml-auto font-semibold tabular-nums">{count(value)}</b>
              </li>
            ))}
          </ul>
          <ScrollToHash id="unfinished" />
        </AdminCard>
      </div>
    </div>
  );
}
