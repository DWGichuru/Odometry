import AdminCard from "@/components/admin/AdminCard";
import MeterRow from "@/components/admin/MeterRow";
import NoShiftsInPeriod from "@/components/admin/NoShiftsInPeriod";
import PeriodTag from "@/components/admin/PeriodTag";
import { summarizeFeatureMix, type MixShare } from "@/lib/admin-feature-use";
import { formatRate } from "@/lib/admin-growth";
import { periodTag, type Period } from "@/lib/admin-period";
import { getUsageShifts } from "@/lib/services/admin-usage";
import { Platform } from "@/types/shift";

export const PLATFORMS_TITLE = "Platforms";

const PLATFORMS = [
  { platform: Platform.UBER, label: "Uber", fill: "bg-uber" },
  { platform: Platform.DOORDASH, label: "DoorDash", fill: "bg-doordash" },
  { platform: Platform.LYFT, label: "Lyft", fill: "bg-lyft" },
];

function ShareRow({ label, share, fill }: { label: string; share: MixShare; fill: string }) {
  return (
    <MeterRow
      label={label}
      detail={`${share.count.toLocaleString("en-US")} ${share.count === 1 ? "shift" : "shifts"}`}
      value={formatRate(share.rate)}
      share={share.rate ?? 0}
      fill={fill}
    />
  );
}

export default async function PlatformsCard({ period }: { period: Period }) {
  const mix = summarizeFeatureMix(await getUsageShifts(), new Date(), period);

  return (
    <AdminCard title={PLATFORMS_TITLE} icon="grid">
      <PeriodTag className="mb-4">{periodTag(period)}</PeriodTag>
      {mix.totalShifts === 0 ? (
        <NoShiftsInPeriod period={period} />
      ) : (
        <>
          <ul className="grid gap-4 text-sm">
            {PLATFORMS.map(({ platform, label, fill }) => (
              <ShareRow key={platform} label={label} share={mix.platforms[platform]} fill={fill} />
            ))}
          </ul>
          <ul className="mt-5 grid gap-4 border-t border-border pt-5 text-sm">
            <ShareRow label="More than one app" share={mix.multiApp} fill="bg-bar-base" />
          </ul>
        </>
      )}
      <p className="mt-auto max-w-[75ch] pt-4 text-[13px] text-muted">
        A shift with two apps counts under both, so shares add up to more than 100%.
      </p>
    </AdminCard>
  );
}
