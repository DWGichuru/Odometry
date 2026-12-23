import AdminPageHead from "@/components/admin/AdminPageHead";
import AiUseCard, { AI_USE_TITLE } from "@/components/admin/AiUseCard";
import CardBoundary from "@/components/admin/CardBoundary";
import { CardSkeleton } from "@/components/admin/CardStates";
import ClientsCard, { CLIENTS_TITLE } from "@/components/admin/ClientsCard";
import CurrencyCard, { CURRENCY_TITLE } from "@/components/admin/CurrencyCard";
import EntryMethodCard, { ENTRY_METHOD_TITLE } from "@/components/admin/EntryMethodCard";
import ErrorsCard, { ERRORS_TITLE } from "@/components/admin/ErrorsCard";
import InsightsColumn, { INSIGHTS_TITLE } from "@/components/admin/InsightsColumn";
import OdometerPhotosCard, { ODOMETER_TITLE } from "@/components/admin/OdometerPhotosCard";
import PeriodControl from "@/components/admin/PeriodControl";
import PlatformsCard, { PLATFORMS_TITLE } from "@/components/admin/PlatformsCard";
import RequestsCard, { REQUESTS_TITLE } from "@/components/admin/RequestsCard";
import ScreenshotsCard, { SCREENSHOTS_TITLE } from "@/components/admin/ScreenshotsCard";
import SourcesCard, { SOURCES_TITLE } from "@/components/admin/SourcesCard";
import ShiftsByMonthCard, { SHIFTS_BY_MONTH_TITLE } from "@/components/admin/ShiftsByMonthCard";
import ShiftStats, { ShiftStatsSkeleton } from "@/components/admin/ShiftStats";
import VisitsCard, { VISITS_TITLE } from "@/components/admin/VisitsCard";
import { parsePeriod } from "@/lib/admin-period";
import { adminMetadata, requireAdmin } from "@/lib/services/admin-access";

export const generateMetadata = () => adminMetadata("Usage");

const PATH = "/admin/usage";

interface AdminUsagePageProps {
  searchParams: Promise<{ period?: string | string[] }>;
}

export default async function AdminUsagePage({ searchParams }: AdminUsagePageProps) {
  await requireAdmin();
  const period = parsePeriod((await searchParams).period);

  return (
    <>
      <AdminPageHead
        title="Usage"
        description="How people find and use Odometry, how drivers log shifts, and what it all adds up to."
      >
        <PeriodControl path={PATH} selected={period} />
      </AdminPageHead>

      <div className="grid grid-cols-12 gap-4 max-[42.5em]:gap-3">
        <CardBoundary
          title="Shift totals"
          subject="shift totals"
          className="col-span-12"
          route={PATH}
          skeleton={<ShiftStatsSkeleton />}
          load={() => ShiftStats({ period })}
        />
        <CardBoundary
          title={SHIFTS_BY_MONTH_TITLE}
          subject="shifts by month"
          className="col-span-8 max-[67.5em]:col-span-12"
          route={PATH}
          skeleton={<CardSkeleton title={SHIFTS_BY_MONTH_TITLE} height="h-[260px]" />}
          load={ShiftsByMonthCard}
        />
        <CardBoundary
          title={ENTRY_METHOD_TITLE}
          subject="entry methods"
          className="col-span-4 max-[67.5em]:col-span-12"
          route={PATH}
          skeleton={<CardSkeleton title={ENTRY_METHOD_TITLE} height="h-[260px]" />}
          load={() => EntryMethodCard({ period })}
        />
        <CardBoundary
          title={PLATFORMS_TITLE}
          subject="platforms"
          className="col-span-6 max-[42.5em]:col-span-12"
          route={PATH}
          skeleton={<CardSkeleton title={PLATFORMS_TITLE} height="h-60" />}
          load={() => PlatformsCard({ period })}
        />
        <CardBoundary
          title={INSIGHTS_TITLE}
          subject="insights and unfinished shifts"
          className="col-span-6 max-[42.5em]:col-span-12"
          route={PATH}
          skeleton={<CardSkeleton title={INSIGHTS_TITLE} height="h-60" />}
          load={() => InsightsColumn({ period })}
        />
        <CardBoundary
          title={VISITS_TITLE}
          subject="website visits"
          className="col-span-6 max-[67.5em]:col-span-12"
          route={PATH}
          skeleton={<CardSkeleton title={VISITS_TITLE} height="h-60" />}
          load={() => VisitsCard({ period })}
        />
        <CardBoundary
          title={SOURCES_TITLE}
          subject="traffic sources"
          className="col-span-6 max-[67.5em]:col-span-12"
          route={PATH}
          skeleton={<CardSkeleton title={SOURCES_TITLE} height="h-60" />}
          load={() => SourcesCard({ period })}
        />
        <CardBoundary
          title={CLIENTS_TITLE}
          subject="web and iOS use"
          className="col-span-6 max-[67.5em]:col-span-12"
          route={PATH}
          skeleton={<CardSkeleton title={CLIENTS_TITLE} height="h-60" />}
          load={() => ClientsCard({ period })}
        />
        <CardBoundary
          title={REQUESTS_TITLE}
          subject="insight requests and exports"
          className="col-span-6 max-[67.5em]:col-span-12"
          route={PATH}
          skeleton={<CardSkeleton title={REQUESTS_TITLE} height="h-60" />}
          load={() => RequestsCard({ period })}
        />
        <CardBoundary
          title={ODOMETER_TITLE}
          subject="odometer photos"
          className="col-span-6 max-[67.5em]:col-span-12"
          route={PATH}
          skeleton={<CardSkeleton title={ODOMETER_TITLE} height="h-90" />}
          load={() => OdometerPhotosCard({ period })}
        />
        <CardBoundary
          title={SCREENSHOTS_TITLE}
          subject="screenshot imports"
          className="col-span-6 max-[67.5em]:col-span-12"
          route={PATH}
          skeleton={<CardSkeleton title={SCREENSHOTS_TITLE} height="h-90" />}
          load={() => ScreenshotsCard({ period })}
        />
        <CardBoundary
          title={CURRENCY_TITLE}
          subject="earnings by currency"
          className="col-span-12"
          route={PATH}
          skeleton={<CardSkeleton title={CURRENCY_TITLE} height="h-40" />}
          load={CurrencyCard}
        />
        <CardBoundary
          title={AI_USE_TITLE}
          subject="AI use"
          className="col-span-12"
          route={PATH}
          skeleton={<CardSkeleton title={AI_USE_TITLE} height="h-90" />}
          load={AiUseCard}
        />
        <CardBoundary
          title={ERRORS_TITLE}
          subject="errors"
          className="col-span-12"
          route={PATH}
          skeleton={<CardSkeleton title={ERRORS_TITLE} height="h-60" />}
          load={ErrorsCard}
        />
      </div>

    </>
  );
}
