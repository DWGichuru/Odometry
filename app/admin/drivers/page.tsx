import AccountStandingCard, { STANDING_TITLE } from "@/components/admin/AccountStandingCard";
import ActivityStats, { ActivityStatsSkeleton } from "@/components/admin/ActivityStats";
import AdminPageHead from "@/components/admin/AdminPageHead";
import CardBoundary from "@/components/admin/CardBoundary";
import { CardSkeleton } from "@/components/admin/CardStates";
import CompareControl from "@/components/admin/CompareControl";
import RetentionCard, { RETENTION_TITLE } from "@/components/admin/RetentionCard";
import SignUpStepsCard, { STEPS_TITLE } from "@/components/admin/SignUpStepsCard";
import { parseCompare } from "@/lib/admin-compare";
import { adminMetadata, requireAdmin } from "@/lib/services/admin-access";

const PATH = "/admin/drivers";

export const generateMetadata = () => adminMetadata("Drivers");

interface AdminDriversPageProps {
  searchParams: Promise<{ compare?: string | string[] }>;
}

export default async function AdminDriversPage({ searchParams }: AdminDriversPageProps) {
  await requireAdmin();
  const compareDays = parseCompare((await searchParams).compare);

  return (
    <>
      <AdminPageHead
        title="Drivers"
        description="Sign-ups, first shifts, and who keeps coming back. Only the deletion counts include deleted accounts, so other past figures can shrink and growth can read high."
      >
        <CompareControl path={PATH} selected={compareDays} />
      </AdminPageHead>

      <div className="grid grid-cols-12 gap-4 max-[42.5em]:gap-3">
        <CardBoundary
          title="Active drivers"
          subject="active drivers"
          className="col-span-12"
          route={PATH}
          skeleton={<ActivityStatsSkeleton />}
          load={() => ActivityStats({ compareDays })}
        />
        <CardBoundary
          title={STEPS_TITLE}
          subject="sign-up steps"
          className="col-span-7 max-[67.5em]:col-span-12"
          route={PATH}
          skeleton={<CardSkeleton title={STEPS_TITLE} height="h-90" />}
          load={SignUpStepsCard}
        />
        <CardBoundary
          title={STANDING_TITLE}
          subject="account standing"
          className="col-span-5 max-[67.5em]:col-span-12"
          route={PATH}
          skeleton={<CardSkeleton title={STANDING_TITLE} height="h-90" />}
          load={AccountStandingCard}
        />
        <CardBoundary
          title={RETENTION_TITLE}
          subject="retention"
          className="col-span-12"
          route={PATH}
          skeleton={<CardSkeleton title={RETENTION_TITLE} height="h-65" />}
          load={RetentionCard}
        />
      </div>
    </>
  );
}
