import MeterRow from "@/components/admin/MeterRow";
import { MIN_SHARE_TOTAL, shareRate, type Share } from "@/lib/admin-events";
import { formatRate } from "@/lib/admin-growth";

export const SHARE_NOTE = `Percentages appear once there are ${MIN_SHARE_TOTAL} or more.`;

interface ShareRowProps {
  label: string;
  share: Share;
  /** What the total counts, such as "readings". */
  noun: string;
}

/** A share of recorded events, with its counts. Too few show the counts alone. */
export default function ShareRow({ label, share, noun }: ShareRowProps) {
  const rate = shareRate(share);
  const count = (value: number) => value.toLocaleString("en-US");
  return (
    <MeterRow
      label={label}
      detail={share.total === 0 ? `No ${noun} yet` : `${count(share.part)} of ${count(share.total)} ${noun}`}
      value={rate === null ? "-" : formatRate(rate)}
      share={rate ?? 0}
      fill="bg-series-1"
    />
  );
}
