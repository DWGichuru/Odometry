import type { CSSProperties } from "react";

interface MeterRowProps {
  label: string;
  detail: string;
  value: string;
  /** From 0 to 1. */
  share: number;
  /** Tailwind background class for the filled part. */
  fill: string;
}

export default function MeterRow({ label, detail, value, share, fill }: MeterRowProps) {
  return (
    <li className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5">
      <span className="font-medium">
        {label} <small className="text-[13px] font-normal text-muted">{detail}</small>
      </span>
      <b className="font-semibold tabular-nums">{value}</b>
      <div aria-hidden="true" className="col-span-full h-3.5 overflow-hidden rounded-[5px] bg-surface-raised">
        <div
          style={{ "--share": `${Math.min(share, 1) * 100}%` } as CSSProperties}
          className={`h-full w-(--share) rounded-r-[5px] ${fill}`}
        />
      </div>
    </li>
  );
}
