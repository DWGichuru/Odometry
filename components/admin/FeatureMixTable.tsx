import type { FeatureMix, MixShare } from "@/lib/admin-feature-use";
import { formatRate } from "@/lib/admin-growth";
import { PLATFORM_LABELS } from "@/lib/platform";
import { EntrySource, Platform } from "@/types/shift";

interface FeatureMixTableProps {
  last30Days: FeatureMix;
  allTime: FeatureMix;
}

interface MixRow {
  label: string;
  share: (mix: FeatureMix) => MixShare;
}

const GROUPS: { title: string; rows: MixRow[] }[] = [
  {
    title: "Entry method",
    rows: [
      { label: "Odometer", share: (mix) => mix.entrySources[EntrySource.ODOMETER] },
      { label: "Screenshot", share: (mix) => mix.entrySources[EntrySource.SCREENSHOT] },
      { label: "Manual", share: (mix) => mix.entrySources[EntrySource.MANUAL] },
    ],
  },
  {
    title: "Platform",
    rows: [
      ...Object.values(Platform).map((platform) => ({
        label: PLATFORM_LABELS[platform],
        share: (mix: FeatureMix) => mix.platforms[platform],
      })),
      { label: "More than one app", share: (mix) => mix.multiApp },
    ],
  },
];

function ShareCell({ share }: { share: MixShare }) {
  if (share.rate === null) {
    return <td className="py-2 text-right text-muted">No data yet</td>;
  }
  return (
    <td className="py-2 text-right tabular-nums">
      <span className="font-semibold">{formatRate(share.rate)}</span>
      <span className="block text-xs text-muted">
        {share.count.toLocaleString("en-US")} {share.count === 1 ? "shift" : "shifts"}
      </span>
    </td>
  );
}

export default function FeatureMixTable({ last30Days, allTime }: FeatureMixTableProps) {
  return (
    <table className="w-full text-[13px]">
      <thead>
        <tr className="text-left text-xs text-muted">
          <th scope="col" className="pb-2 font-medium">Share of shifts</th>
          <th scope="col" className="pb-2 text-right font-medium">Last 30 days</th>
          <th scope="col" className="pb-2 text-right font-medium">All time</th>
        </tr>
      </thead>
      {GROUPS.map((group) => (
        <tbody key={group.title}>
          <tr className="border-t border-border">
            <th scope="rowgroup" colSpan={3} className="pt-3 pb-1 text-left text-xs font-medium text-muted">
              {group.title}
            </th>
          </tr>
          {group.rows.map((row) => (
            <tr key={row.label} className="border-t border-border align-top">
              <th scope="row" className="py-2 text-left font-medium">{row.label}</th>
              <ShareCell share={row.share(last30Days)} />
              <ShareCell share={row.share(allTime)} />
            </tr>
          ))}
        </tbody>
      ))}
    </table>
  );
}
