import { gaugeSegments } from "@/lib/admin-chart";

interface GaugeProps {
  /** 0 to 1, or null when there is nothing to measure. */
  share: number | null;
  /** Under the figure, such as "subscribed". */
  caption: string;
  /** Shown in place of the figure when `share` is null. */
  emptyLabel: string;
}

export default function Gauge({ share, caption, emptyLabel }: GaugeProps) {
  return (
    <div className="relative mx-auto mt-2 w-full max-w-82.5">
      <svg viewBox="6 6 288 146" aria-hidden="true" className="w-full">
        {gaugeSegments(share).map((segment) => (
          <path key={segment.d} d={segment.d} className={segment.on ? "fill-series-1" : "fill-gauge-track"} />
        ))}
      </svg>
      <p className="absolute inset-x-0 bottom-0 text-center text-sm text-muted">
        {share === null ? (
          <strong className="block text-[22px] leading-[1.1] font-semibold tracking-[-0.02em] text-text-secondary">
            {emptyLabel}
          </strong>
        ) : (
          <strong className="block text-[38px] leading-[1.1] font-semibold tracking-[-0.035em] text-foreground">
            {Math.round(share * 100)}%
          </strong>
        )}
        {caption}
      </p>
    </div>
  );
}
