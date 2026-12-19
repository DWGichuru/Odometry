import type { CSSProperties } from "react";
import AdminCard from "@/components/admin/AdminCard";
import { EmptyBox } from "@/components/admin/CardStates";
import Facts from "@/components/admin/Facts";
import { ACTIVATION_DAYS, ENGAGED_SHIFTS, formatWait } from "@/lib/admin-activation";
import { formatRate, rate } from "@/lib/admin-growth";
import { getActivationStats } from "@/lib/services/admin-activation";
import { getGrowthStats } from "@/lib/services/admin-growth";

export const STEPS_TITLE = "From sign-up to regular driver";

export default async function SignUpStepsCard() {
  const [growth, activation] = await Promise.all([getGrowthStats(), getActivationStats()]);
  const total = activation.total;
  const steps = [
    { label: "Signed up", count: total },
    { label: "Verified their email", count: growth.verifiedUsers },
    { label: "Logged a first shift", count: total - activation.neverLogged },
    { label: `Logged ${ENGAGED_SHIFTS} or more shifts`, count: activation.engaged },
  ];

  return (
    <AdminCard title={STEPS_TITLE} subtitle="All accounts, all time" icon="flag">
      {total === 0 ? (
        <EmptyBox title="No accounts yet">Each step appears here after the first sign-up.</EmptyBox>
      ) : (
        <>
          <ul className="grid gap-4 text-sm">
            {steps.map(({ label, count }) => {
              const share = rate(count, total) ?? 0;
              return (
                <li key={label} className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5">
                  <span className="font-medium">
                    {label} <small className="text-[13px] font-normal text-muted">{formatRate(share)}</small>
                  </span>
                  <b className="font-semibold tabular-nums">{count.toLocaleString("en-US")}</b>
                  <div aria-hidden="true" className="col-span-full h-3.5 overflow-hidden rounded-[5px] bg-surface-raised">
                    <div
                      style={{ "--share": `${share * 100}%` } as CSSProperties}
                      className="h-full w-(--share) rounded-r-[5px] bg-series-1"
                    />
                  </div>
                </li>
              );
            })}
          </ul>
          <Facts
            facts={[
              {
                label: `First shift within ${ACTIVATION_DAYS} days`,
                detail: `${activation.activated.toLocaleString("en-US")} of ${activation.eligible.toLocaleString("en-US")} accounts at least ${ACTIVATION_DAYS} days old`,
                value: activation.activationRate === null ? null : formatRate(activation.activationRate),
              },
              {
                label: "Median time to first shift",
                detail: "Drivers who logged one",
                value:
                  activation.medianMsToFirstShift === null ? null : formatWait(activation.medianMsToFirstShift),
              },
            ]}
          />
        </>
      )}
    </AdminCard>
  );
}
