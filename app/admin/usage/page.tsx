import AdminPageHead from "@/components/admin/AdminPageHead";
import AdminStat from "@/components/admin/AdminStat";
import AiUseTable from "@/components/admin/AiUseTable";
import CurrencyTable from "@/components/admin/CurrencyTable";
import ErrorTable from "@/components/admin/ErrorTable";
import FeatureMixTable from "@/components/admin/FeatureMixTable";
import { MONTHLY_DAYS } from "@/lib/admin-engagement";
import { STUCK_SESSION_HOURS } from "@/lib/admin-feature-use";
import { formatDay } from "@/lib/admin-format";
import { formatRate } from "@/lib/admin-growth";
import { MIN_DRIVERS_FOR_EARNINGS } from "@/lib/admin-totals";
import { formatCost } from "@/lib/ai-usage";
import { MIN_SHIFTS, MONTHLY_CAP } from "@/lib/insight-limits";
import { adminMetadata, requireAdmin } from "@/lib/services/admin-access";
import { getEngagementStats } from "@/lib/services/admin-engagement";
import { getFeatureUseStats } from "@/lib/services/admin-feature-use";
import { getDriverTotals } from "@/lib/services/admin-totals";
import { getAiUse } from "@/lib/services/ai-usage";
import { getErrorStats } from "@/lib/services/errors";
import { kmToMiles } from "@/lib/units";

export const generateMetadata = () => adminMetadata("Usage");

export default async function AdminUsagePage() {
  await requireAdmin();
  const [engagement, featureUse, totals, aiUse, errors] = await Promise.all([
    getEngagementStats(),
    getFeatureUseStats(),
    getDriverTotals(),
    getAiUse(),
    getErrorStats(),
  ]);
  const aiCostPerDriver =
    aiUse.costUsd !== null && engagement.monthly > 0 ? aiUse.costUsd / engagement.monthly : null;

  return (
    <>
      <AdminPageHead
        title="Usage"
        description="How drivers log shifts, which apps they drive for, and what it all adds up to."
      />

      <h2 className="mb-2 text-[15px] font-semibold tracking-[-0.01em]">Feature use</h2>
      <section className="rounded-lg border border-border bg-surface p-5 shadow-md">
        <h3 className="mb-3 text-[15px] font-semibold tracking-[-0.01em]">How shifts are logged</h3>
        <FeatureMixTable last30Days={featureUse.last30Days} allTime={featureUse.allTime} />
        <p className="mt-3 text-xs text-muted">
          By the day a shift was logged. Odometer includes readings the driver typed. iOS
          screenshot imports count as manual, so screenshots read low. A shift with two apps
          counts under both.
        </p>
      </section>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <AdminStat
          label="Shifts never ended"
          value={featureUse.sessions.neverEnded.toLocaleString("en-US")}
          detail={`Started by odometer over ${STUCK_SESSION_HOURS} hours ago and still open`}
        />
        <AdminStat
          label="Shifts never saved"
          value={featureUse.sessions.neverSaved.toLocaleString("en-US")}
          detail={`Ended over ${STUCK_SESSION_HOURS} hours ago, still waiting for review`}
        />
        <AdminStat
          label="Insights created"
          value={featureUse.insights.last30Days.toLocaleString("en-US")}
          detail={`Last ${MONTHLY_DAYS} days. ${featureUse.insights.allTime.toLocaleString("en-US")} all time`}
        />
        <AdminStat
          label="Drivers using insights"
          value={formatRate(featureUse.insights.users.rate)}
          detail={`${featureUse.insights.users.used} of ${featureUse.insights.users.eligible} drivers with ${MIN_SHIFTS} or more shifts`}
        />
        <AdminStat
          label="At the insight limit"
          value={featureUse.insights.atMonthlyLimit.toLocaleString("en-US")}
          detail={`Drivers who used all ${MONTHLY_CAP} this month (UTC)`}
        />
      </div>

      <h2 className="mt-6 mb-2 text-[15px] font-semibold tracking-[-0.01em]">Driver totals</h2>
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <AdminStat
          label="Hours worked"
          value={totals.hours.toLocaleString("en-US", { maximumFractionDigits: 0 })}
          detail={`Across ${totals.shifts.toLocaleString("en-US")} shifts, all time`}
        />
        <AdminStat
          label="Trips completed"
          value={totals.trips.toLocaleString("en-US")}
          detail="All time"
        />
        <AdminStat
          label="Distance covered"
          value={`${totals.distanceKm.toLocaleString("en-US", { maximumFractionDigits: 0 })} km`}
          detail={`${kmToMiles(totals.distanceKm).toLocaleString("en-US", { maximumFractionDigits: 0 })} miles, all time`}
        />
      </div>

      <section className="rounded-lg border border-border bg-surface p-5 shadow-md">
        <h3 className="mb-3 text-[15px] font-semibold tracking-[-0.01em]">Earnings by currency</h3>
        <CurrencyTable totals={totals.byCurrency} />
        <p className="mt-3 text-xs text-muted">
          All time, using each driver&rsquo;s current currency. Changing it moves their past
          earnings too, without converting them. Amounts are hidden for currencies with fewer
          than {MIN_DRIVERS_FOR_EARNINGS} drivers.
        </p>
      </section>

      <h2 className="mt-6 mb-2 text-[15px] font-semibold tracking-[-0.01em]">AI use</h2>
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <AdminStat
          label="Estimated AI cost"
          value={formatCost(aiUse.costUsd)}
          detail={`Last ${MONTHLY_DAYS} days`}
        />
        <AdminStat
          label="AI cost per active driver"
          value={formatCost(aiCostPerDriver)}
          detail={`Drivers who logged a shift in the last ${MONTHLY_DAYS} days`}
        />
        <AdminStat
          label="Internal AI cost"
          value={formatCost(aiUse.internalCostUsd)}
          detail="Admin, demo, and test accounts"
        />
      </div>

      <section className="rounded-lg border border-border bg-surface p-5 shadow-md">
        <h3 className="mb-3 text-[15px] font-semibold tracking-[-0.01em]">AI requests</h3>
        <AiUseTable byKind={aiUse.byKind} />
        <p className="mt-3 text-xs text-muted">
          {aiUse.firstDay
            ? `First request in this period: ${formatDay(aiUse.firstDay)} (UTC). `
            : "No requests in this period. "}
          Worked means the answer looked complete, not that it was right. Costs are estimates
          from OpenAI&rsquo;s list prices.
          {aiUse.withoutCost > 0 &&
            ` Answered requests missing from the costs: ${aiUse.withoutCost.toLocaleString("en-US")}.`}
        </p>
      </section>

      <h2 className="mt-6 mb-2 text-[15px] font-semibold tracking-[-0.01em]">Errors</h2>
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <AdminStat
          label="Errors"
          value={errors.last30Days.toLocaleString("en-US")}
          detail={`Last ${MONTHLY_DAYS} days`}
        />
        <AdminStat
          label="Errors this week"
          value={errors.last7Days.toLocaleString("en-US")}
          detail={`Last 7 days. ${errors.previous7Days.toLocaleString("en-US")} in the 7 days before`}
        />
        <AdminStat
          label="Rejected webhooks"
          value={(errors.rejectedWebhooks.stripe + errors.rejectedWebhooks.apple).toLocaleString("en-US")}
          detail={`${errors.rejectedWebhooks.stripe} Stripe, ${errors.rejectedWebhooks.apple} App Store. Bad signature, last ${MONTHLY_DAYS} days`}
        />
      </div>

      <section className="rounded-lg border border-border bg-surface p-5 shadow-md">
        <div className="mb-3 flex items-baseline justify-between">
          <h3 className="text-[15px] font-semibold tracking-[-0.01em]">Most frequent errors</h3>
          <span className="text-xs font-medium text-muted">Last {MONTHLY_DAYS} days (UTC)</span>
        </div>
        <ErrorTable types={errors.types} />
        <p className="mt-3 text-xs text-muted">
          {errors.hiddenTypes > 0 &&
            `Less frequent types not shown: ${errors.hiddenTypes.toLocaleString("en-US")}. `}
          Includes admin, demo, and test accounts, because errors aren&rsquo;t linked to an
          account. Counts are failures, not drivers affected: one retry can add several. Browser
          and iOS errors aren&rsquo;t counted.
        </p>
      </section>
    </>
  );
}
