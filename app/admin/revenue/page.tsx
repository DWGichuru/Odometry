import AdminPageHead from "@/components/admin/AdminPageHead";
import AccountsBySubscriptionCard, { ACCOUNTS_TITLE } from "@/components/admin/AccountsBySubscriptionCard";
import CardBoundary from "@/components/admin/CardBoundary";
import { CardSkeleton } from "@/components/admin/CardStates";
import CheckoutsCard, { CHECKOUTS_TITLE } from "@/components/admin/CheckoutsCard";
import ChurnCard, { CHURN_TITLE } from "@/components/admin/ChurnCard";
import GainedLostCard, { GAINED_LOST_TITLE } from "@/components/admin/GainedLostCard";
import MrrByMonthCard, { MRR_BY_MONTH_TITLE } from "@/components/admin/MrrByMonthCard";
import PeriodControl from "@/components/admin/PeriodControl";
import RevenueStats, { RevenueStatsSkeleton } from "@/components/admin/RevenueStats";
import StripeMrrCard, { STRIPE_MRR_TITLE } from "@/components/admin/StripeMrrCard";
import StripeRevenueCard, { STRIPE_REVENUE_TITLE } from "@/components/admin/StripeRevenueCard";
import SubscribersCard, { SUBSCRIBERS_TITLE } from "@/components/admin/SubscribersCard";
import TrialToPaidCard, { TRIAL_TO_PAID_TITLE } from "@/components/admin/TrialToPaidCard";
import { parsePeriod } from "@/lib/admin-period";
import { adminMetadata, requireAdmin } from "@/lib/services/admin-access";

export const generateMetadata = () => adminMetadata("Revenue");

const PATH = "/admin/revenue";

interface AdminRevenuePageProps {
  searchParams: Promise<{ period?: string | string[] }>;
}

export default async function AdminRevenuePage({ searchParams }: AdminRevenuePageProps) {
  await requireAdmin();
  const period = parsePeriod((await searchParams).period);

  return (
    <>
      <AdminPageHead
        title="Revenue"
        description="Trials, payers, and estimates from the app. Stripe's charges, refunds, fees, net, and MRR after discounts come straight from Stripe."
      >
        <PeriodControl path={PATH} selected={period} />
      </AdminPageHead>

      <div className="grid grid-cols-12 gap-4 max-[42.5em]:gap-3">
        <CardBoundary
          title="Subscription totals"
          subject="subscription totals"
          className="col-span-12"
          route={PATH}
          skeleton={<RevenueStatsSkeleton />}
          load={() => RevenueStats({ period })}
        />
        <CardBoundary
          title={MRR_BY_MONTH_TITLE}
          subject="MRR by month"
          className="col-span-8 max-[67.5em]:col-span-12"
          route={PATH}
          skeleton={<CardSkeleton title={MRR_BY_MONTH_TITLE} height="h-[260px]" />}
          load={MrrByMonthCard}
        />
        <CardBoundary
          title={TRIAL_TO_PAID_TITLE}
          subject="trial to paid"
          className="col-span-4 max-[67.5em]:col-span-12"
          route={PATH}
          skeleton={<CardSkeleton title={TRIAL_TO_PAID_TITLE} height="h-[260px]" />}
          load={() => TrialToPaidCard({ period })}
        />
        <CardBoundary
          title={STRIPE_REVENUE_TITLE}
          subject="Stripe revenue by month"
          className="col-span-8 max-[67.5em]:col-span-12"
          route={PATH}
          skeleton={<CardSkeleton title={STRIPE_REVENUE_TITLE} height="h-[260px]" />}
          load={StripeRevenueCard}
        />
        <CardBoundary
          title={STRIPE_MRR_TITLE}
          subject="Stripe MRR and checkouts"
          className="col-span-4 max-[67.5em]:col-span-12"
          route={PATH}
          skeleton={<CardSkeleton title={STRIPE_MRR_TITLE} height="h-[260px]" />}
          load={() => StripeMrrCard({ period })}
        />
        <CardBoundary
          title={GAINED_LOST_TITLE}
          subject="subscribers gained and lost"
          className="col-span-7 max-[67.5em]:col-span-12"
          route={PATH}
          skeleton={<CardSkeleton title={GAINED_LOST_TITLE} height="h-[260px]" />}
          load={GainedLostCard}
        />
        <CardBoundary
          title={SUBSCRIBERS_TITLE}
          subject="subscribers"
          className="col-span-5 max-[67.5em]:col-span-12"
          route={PATH}
          skeleton={<CardSkeleton title={SUBSCRIBERS_TITLE} height="h-[260px]" />}
          load={SubscribersCard}
        />
        <CardBoundary
          title={CHURN_TITLE}
          subject="churn and recovery"
          className="col-span-12"
          route={PATH}
          skeleton={<CardSkeleton title={CHURN_TITLE} height="h-[260px]" />}
          load={ChurnCard}
        />
        <CardBoundary
          title={CHECKOUTS_TITLE}
          subject="checkouts"
          className="col-span-12"
          route={PATH}
          skeleton={<CardSkeleton title={CHECKOUTS_TITLE} height="h-60" />}
          load={() => CheckoutsCard({ period })}
        />
        <CardBoundary
          title={ACCOUNTS_TITLE}
          subject="accounts by subscription"
          className="col-span-12"
          route={PATH}
          skeleton={<CardSkeleton title={ACCOUNTS_TITLE} height="h-[260px]" />}
          load={AccountsBySubscriptionCard}
        />
      </div>
    </>
  );
}
