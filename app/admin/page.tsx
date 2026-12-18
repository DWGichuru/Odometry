import type { Metadata } from "next";
import AdminStat from "@/components/admin/AdminStat";
import WeeklyBarChart from "@/components/admin/WeeklyBarChart";
import { ACTIVATION_DAYS, ENGAGED_SHIFTS, formatWait } from "@/lib/admin-activation";
import { formatRate } from "@/lib/admin-growth";
import { requireAdmin } from "@/lib/services/admin-access";
import { getActivationStats } from "@/lib/services/admin-activation";
import { getGrowthStats } from "@/lib/services/admin-growth";

export const metadata: Metadata = {
  title: "Admin | Odometry",
  robots: { index: false, follow: false },
};

export default async function AdminPage() {
  await requireAdmin();
  const [growth, activation] = await Promise.all([getGrowthStats(), getActivationStats()]);
  const thisWeek = growth.weekly[growth.weekly.length - 1];

  return (
    <div className="mx-auto w-full max-w-4xl flex-1 p-4">
      <div className="pt-2 pb-4">
        <h1 className="text-2xl font-bold tracking-tight">Admin</h1>
        <p className="mt-1 text-[13px] text-muted">
          Leaves out admin, demo, and test accounts. Deleted accounts and shifts are gone
          from the database, so past figures can shrink.
        </p>
      </div>

      <h2 className="mb-2 text-[15px] font-semibold tracking-[-0.01em]">Growth</h2>
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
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
      </div>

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
    </div>
  );
}
