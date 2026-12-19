import AdminPageHead from "@/components/admin/AdminPageHead";
import AdminStat from "@/components/admin/AdminStat";
import WeeklyBarChart from "@/components/admin/WeeklyBarChart";
import { adminMetadata, requireAdmin } from "@/lib/services/admin-access";
import { getGrowthStats } from "@/lib/services/admin-growth";

export const generateMetadata = () => adminMetadata("Overview");

export default async function AdminOverviewPage() {
  await requireAdmin();
  const growth = await getGrowthStats();
  const thisWeek = growth.weekly[growth.weekly.length - 1];

  return (
    <>
      <AdminPageHead
        title="Overview"
        description="Who is signing up, staying, and paying. Leaves out admin, demo, and test accounts."
      />

      <h2 className="mb-2 text-[15px] font-semibold tracking-[-0.01em]">Growth</h2>
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <AdminStat label="Total accounts" value={growth.totalUsers.toLocaleString("en-US")} />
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
        <p className="mt-3 text-xs text-muted">
          Deleted accounts are gone, so past figures can shrink.
        </p>
      </section>
    </>
  );
}
