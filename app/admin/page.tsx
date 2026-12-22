import AdminPageHead from "@/components/admin/AdminPageHead";
import CardBoundary from "@/components/admin/CardBoundary";
import { CardSkeleton } from "@/components/admin/CardStates";
import NeedsAttentionCard, { ATTENTION_TITLE } from "@/components/admin/NeedsAttentionCard";
import OverviewStats, { OverviewStatsSkeleton } from "@/components/admin/OverviewStats";
import GainedLostCard, { GAINED_LOST_TITLE } from "@/components/admin/GainedLostCard";
import PeriodControl from "@/components/admin/PeriodControl";
import RetentionByMonthCard, { RETENTION_BY_MONTH_TITLE } from "@/components/admin/RetentionByMonthCard";
import SignUpsCard, { SIGN_UPS_TITLE } from "@/components/admin/SignUpsCard";
import TrialToPaidStat, { TRIAL_TO_PAID_STAT_TITLE } from "@/components/admin/TrialToPaidStat";
import VendorLinksCard from "@/components/admin/VendorLinksCard";
import { parsePeriod } from "@/lib/admin-period";
import { adminMetadata, requireAdmin } from "@/lib/services/admin-access";

export const generateMetadata = () => adminMetadata("Overview");

const PATH = "/admin";

interface AdminOverviewPageProps {
  searchParams: Promise<{ period?: string | string[] }>;
}

export default async function AdminOverviewPage({ searchParams }: AdminOverviewPageProps) {
  await requireAdmin();
  const period = parsePeriod((await searchParams).period);

  return (
    <>
      <AdminPageHead
        title="Overview"
        description="Who is signing up, staying, and paying. Leaves out admin, demo, and test accounts."
      >
        <PeriodControl path={PATH} selected={period} />
      </AdminPageHead>

      <div className="grid grid-cols-12 gap-4 max-[42.5em]:gap-3">
        <CardBoundary
          title="Top figures"
          subject="top figures"
          className="col-span-12"
          route={PATH}
          skeleton={<OverviewStatsSkeleton />}
          load={() => OverviewStats({ period })}
        />
        <CardBoundary
          title={SIGN_UPS_TITLE}
          subject="sign-ups"
          className="col-span-8 max-[67.5em]:col-span-12"
          route={PATH}
          skeleton={<CardSkeleton title={SIGN_UPS_TITLE} height="h-[260px]" />}
          load={() => SignUpsCard({ period })}
        />
        <div className="col-span-4 flex min-w-0 flex-col gap-4 max-[67.5em]:col-span-12 max-[42.5em]:gap-3">
          <CardBoundary
            title={ATTENTION_TITLE}
            subject="needs attention"
            className=""
            route={PATH}
            skeleton={<CardSkeleton title={ATTENTION_TITLE} height="h-[260px]" />}
            load={() => NeedsAttentionCard({ period })}
          />
          <CardBoundary
            title={TRIAL_TO_PAID_STAT_TITLE}
            subject="trial to paid"
            className="flex-1"
            route={PATH}
            skeleton={<CardSkeleton title={TRIAL_TO_PAID_STAT_TITLE} height="h-21" />}
            load={() => TrialToPaidStat({ period })}
          />
        </div>
        <CardBoundary
          title={RETENTION_BY_MONTH_TITLE}
          subject="week 4 retention"
          className="col-span-6 max-[67.5em]:col-span-12"
          route={PATH}
          skeleton={<CardSkeleton title={RETENTION_BY_MONTH_TITLE} height="h-[260px]" />}
          load={RetentionByMonthCard}
        />
        <CardBoundary
          title={GAINED_LOST_TITLE}
          subject="subscribers gained and lost"
          className="col-span-6 max-[67.5em]:col-span-12"
          route={PATH}
          skeleton={<CardSkeleton title={GAINED_LOST_TITLE} height="h-[260px]" />}
          load={GainedLostCard}
        />
        <div className="col-span-12">
          <VendorLinksCard />
        </div>
      </div>
    </>
  );
}
