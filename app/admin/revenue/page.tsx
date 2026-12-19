import AdminPageHead from "@/components/admin/AdminPageHead";
import AdminStat from "@/components/admin/AdminStat";
import { formatRate } from "@/lib/admin-growth";
import { ENDING_SOON_DAYS } from "@/lib/admin-subscriptions";
import { adminMetadata, requireAdmin } from "@/lib/services/admin-access";
import { getSubscriptionStats } from "@/lib/services/admin-subscriptions";
import { LIFETIME_FREE_CAP, PRO_PRICE_USD } from "@/lib/subscription";

export const generateMetadata = () => adminMetadata("Revenue");

export default async function AdminRevenuePage() {
  await requireAdmin();
  const subscriptions = await getSubscriptionStats();

  return (
    <>
      <AdminPageHead
        title="Revenue"
        description="Trials, payers, and estimated monthly income, before discounts, fees, and tax."
      />

      <h2 className="mb-2 text-[15px] font-semibold tracking-[-0.01em]">Subscriptions</h2>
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
    </>
  );
}
