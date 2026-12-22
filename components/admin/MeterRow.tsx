import type { CSSProperties } from "react";

interface MeterRowProps {
  /** A link target, such as "trials". */
  id?: string;
  label: string;
  detail?: string;
  value: string;
  /** A smaller figure after the value, such as a share. */
  valueNote?: string;
  /** From 0 to 1. */
  share: number;
  /** Tailwind background class for the filled part. */
  fill: string;
}

export default function MeterRow({ id, label, detail, value, valueNote, share, fill }: MeterRowProps) {
  return (
    <li id={id} className="grid scroll-mt-4 grid-cols-[1fr_auto] gap-x-4 gap-y-1.5">
      <span className="font-medium">
        {label} {detail && <small className="text-[13px] font-normal text-muted">{detail}</small>}
      </span>
      <b className="text-right font-semibold tabular-nums">
        {value} {valueNote && <small className="text-xs font-normal text-muted">{valueNote}</small>}
      </b>
      <div aria-hidden="true" className="col-span-full h-3.5 overflow-hidden rounded-[5px] bg-surface-raised">
        <div
          style={{ "--share": `${Math.min(share, 1) * 100}%` } as CSSProperties}
          className={`h-full w-(--share) rounded-r-[5px] ${fill}`}
        />
      </div>
    </li>
  );
}
