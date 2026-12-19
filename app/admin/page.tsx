import type { Metadata } from "next";
import AdminStat from "@/components/admin/AdminStat";
import AiUseTable from "@/components/admin/AiUseTable";
import CurrencyTable from "@/components/admin/CurrencyTable";
import ErrorTable from "@/components/admin/ErrorTable";
import FeatureMixTable from "@/components/admin/FeatureMixTable";
import RetentionTable from "@/components/admin/RetentionTable";
import WeeklyBarChart from "@/components/admin/WeeklyBarChart";
import { ACTIVATION_DAYS, ENGAGED_SHIFTS, formatWait } from "@/lib/admin-activation";
import { formatAverage, MONTHLY_DAYS } from "@/lib/admin-engagement";
import { STUCK_SESSION_HOURS } from "@/lib/admin-feature-use";
import { formatRate } from "@/lib/admin-growth";
import { COHORT_MONTHS } from "@/lib/admin-retention";
import { ENDING_SOON_DAYS } from "@/lib/admin-subscriptions";
import { MIN_DRIVERS_FOR_EARNINGS } from "@/lib/admin-totals";
import { formatCost } from "@/lib/ai-usage";
import { MIN_SHIFTS, MONTHLY_CAP } from "@/lib/insight-limits";
import { requireAdmin } from "@/lib/services/admin-access";
import { getActivationStats } from "@/lib/services/admin-activation";
import { getEngagementStats } from "@/lib/services/admin-engagement";
import { getFeatureUseStats } from "@/lib/services/admin-feature-use";
import { getGrowthStats } from "@/lib/services/admin-growth";
import { getRetentionCohorts } from "@/lib/services/admin-retention";
import { getSubscriptionStats } from "@/lib/services/admin-subscriptions";
import { getDriverTotals } from "@/lib/services/admin-totals";
import { getAiUse } from "@/lib/services/ai-usage";
import { getErrorStats } from "@/lib/services/errors";
import { getAccountHistory } from "@/lib/services/metrics";
import { LIFETIME_FREE_CAP, PRO_PRICE_USD } from "@/lib/subscription";
import { kmToMiles } from "@/lib/units";

export const metadata: Metadata = {
  title: "Admin | Odometry",
  robots: { index: false, follow: false },
};

function formatDay(day: Date): string {
  return day.toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" });
}

export default async function AdminPage() {
  await requireAdmin();
  const [
    growth,
    history,
    activation,
    engagement,
    retention,
    subscriptions,
    featureUse,
    aiUse,
    errors,
    totals,
  ] = await Promise.all([
    getGrowthStats(),
    getAccountHistory(),
    getActivationStats(),
    getEngagementStats(),
    getRetentionCohorts(),
    getSubscriptionStats(),
    getFeatureUseStats(),
    getAiUse(),
    getErrorStats(),
    getDriverTotals(),
  ]);
  const thisWeek = growth.weekly[growth.weekly.length - 1];
  const aiCostPerDriver =
    aiUse.costUsd !== null && engagement.monthly > 0 ? aiUse.costUsd / engagement.monthly : null;
  const since = history.countingSince && formatDay(history.countingSince);

  return (
    <div className="mx-auto w-full max-w-4xl flex-1 p-4">
      <div className="pt-2 pb-4">
        <h1 className="text-2xl font-bold tracking-tight">Admin</h1>
        <p className="mt-1 text-[13px] text-muted">
          Leaves out admin, demo, and test accounts. Only the deletion counts under Growth
          include deleted accounts, so other past figures can shrink.
        </p>
      </div>

      <h2 className="mb-2 text-[15px] font-semibold tracking-[-0.01em]">Growth</h2>
      <div className="mb-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <AdminStat label="Total accounts" value={growth.totalUsers.toLocaleString("en-US")} />
        <AdminStat
          label="Email verified"
          value={formatRate(growth.verifiedRate)}
          detail={`${growth.verifiedUsers} of ${growth.totalUsers} accounts`}
        />
        <AdminStat
          label="New this week"
          value={thisWeek.count.toLocaleString("en-US")}
          detail={`Since ${thisWeek.label} (UTC)`}
        />
        <AdminStat
          label="Accounts ever created"
          value={since ? (growth.totalUsers + history.deleted).toLocaleString("en-US") : "No data yet"}
          detail={since ? `Not counting deletions before ${since}` : "Counting hasn't started"}
        />
        <AdminStat
          label="Accounts deleted"
          value={since ? history.deleted.toLocaleString("en-US") : "No data yet"}
          detail={since ? `Since ${since} (UTC)` : "Counting hasn't started"}
        />
        <AdminStat
          label="Deleted while paying"
          value={since ? history.deletedWhilePaying.toLocaleString("en-US") : "No data yet"}
          detail={
            since
              ? `Of ${history.deleted.toLocaleString("en-US")} deleted accounts`
              : "Counting hasn't started"
          }
        />
      </div>
      <p className="mb-4 text-xs text-muted">
        {history.lastSnapshot
          ? `Last daily snapshot: ${formatDay(history.lastSnapshot)} (UTC)`
          : "No daily snapshot yet"}
      </p>

      <section className="rounded-lg border border-border bg-surface p-5 shadow-md">
        <div className="mb-3 flex items-baseline justify-between">
          <h3 className="text-[15px] font-semibold tracking-[-0.01em]">Sign-ups per week</h3>
          <span className="text-xs font-medium text-muted">Last {growth.weekly.length} weeks</span>
        </div>
        <WeeklyBarChart weeks={growth.weekly} unit="Sign-ups" />
      </section>

      <h2 className="mt-6 mb-2 text-[15px] font-semibold tracking-[-0.01em]">Activation</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <AdminStat
          label={`First shift within ${ACTIVATION_DAYS} days`}
          value={formatRate(activation.activationRate)}
          detail={`${activation.activated} of ${activation.eligible} accounts at least ${ACTIVATION_DAYS} days old`}
        />
        <AdminStat
          label="Median time to first shift"
          value={formatWait(activation.medianMsToFirstShift)}
          detail="Drivers who logged one"
        />
        <AdminStat
          label={`Logged ${ENGAGED_SHIFTS} or more shifts`}
          value={activation.engaged.toLocaleString("en-US")}
          detail={`Of ${activation.total} accounts`}
        />
        <AdminStat
          label="Never logged a shift"
          value={activation.neverLogged.toLocaleString("en-US")}
          detail={`Of ${activation.total} accounts`}
        />
      </div>

      <h2 className="mt-6 mb-2 text-[15px] font-semibold tracking-[-0.01em]">Engagement</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <AdminStat
          label="Daily active drivers"
          value={engagement.daily.toLocaleString("en-US")}
          detail="Logged a shift in the last 24 hours"
        />
        <AdminStat
          label="Weekly active drivers"
          value={engagement.weekly.toLocaleString("en-US")}
          detail="Logged a shift in the last 7 days"
        />
        <AdminStat
          label="Monthly active drivers"
          value={engagement.monthly.toLocaleString("en-US")}
          detail={`Logged a shift in the last ${MONTHLY_DAYS} days`}
        />
        <AdminStat
          label="Shifts per active driver"
          value={formatAverage(engagement.shiftsPerActive)}
          detail={`Last ${MONTHLY_DAYS} days`}
        />
        <AdminStat
          label="Dormant drivers"
          value={engagement.dormant.toLocaleString("en-US")}
          detail={`Logged a shift before, none in ${MONTHLY_DAYS} days`}
        />
      </div>

      <h2 className="mt-6 mb-2 text-[15px] font-semibold tracking-[-0.01em]">Retention</h2>
      <section className="rounded-lg border border-border bg-surface p-5 shadow-md">
        <div className="mb-3 flex items-baseline justify-between">
          <h3 className="text-[15px] font-semibold tracking-[-0.01em]">By sign-up month</h3>
          <span className="text-xs font-medium text-muted">Last {COHORT_MONTHS} months (UTC)</span>
        </div>
        <RetentionTable cohorts={retention} />
        <p className="mt-3 text-xs text-muted">
          Share of accounts that logged a shift in that week after signing up. Week 1 is days
          7 to 13. Deleted accounts are missing, so rates can read high.
        </p>
      </section>

      <h2 className="mt-6 mb-2 text-[15px] font-semibold tracking-[-0.01em]">Subscriptions</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <AdminStat
          label="Active trials"
          value={subscriptions.trials.toLocaleString("en-US")}
          detail="Not subscribed yet"
        />
        <AdminStat
          label="Trials ending soon"
          value={subscriptions.trialsEndingSoon.toLocaleString("en-US")}
          detail={`Within ${ENDING_SOON_DAYS} days`}
        />
        <AdminStat
          label="Expired trials"
          value={subscriptions.expiredTrials.toLocaleString("en-US")}
          detail="Never subscribed"
        />
        <AdminStat
          label="Paying drivers"
          value={subscriptions.paying.total.toLocaleString("en-US")}
          detail={`${subscriptions.paying.stripe} Stripe, ${subscriptions.paying.apple} App Store. Includes renewal turned off until the paid period ends`}
        />
        <AdminStat
          label="Past due"
          value={subscriptions.pastDue.toLocaleString("en-US")}
          detail="Last payment failed"
        />
        <AdminStat
          label="Canceled"
          value={subscriptions.canceled.toLocaleString("en-US")}
          detail="Now, not counting drivers who resubscribed"
        />
        <AdminStat
          label="Trial-to-paid"
          value={formatRate(subscriptions.conversion.rate)}
          detail={`${subscriptions.conversion.converted} of ${subscriptions.conversion.ended} accounts whose trial ended`}
        />
        <AdminStat
          label="Estimated MRR"
          value={subscriptions.estimatedMrrUsd.toLocaleString("en-US", {
            style: "currency",
            currency: "USD",
          })}
          detail={`Payers x $${PRO_PRICE_USD}, before discounts, fees, and tax`}
        />
        <AdminStat
          label="Lifetime-free slots"
          value={`${subscriptions.lifetimeSlotsUsed} of ${LIFETIME_FREE_CAP}`}
          detail="Includes internal accounts"
        />
      </div>

      <h2 className="mt-6 mb-2 text-[15px] font-semibold tracking-[-0.01em]">Feature use</h2>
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
    </div>
  );
}
