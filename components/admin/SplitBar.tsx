import type { CSSProperties } from "react";

export interface SplitPart {
  key: string;
  value: number;
  /** Tailwind background class. */
  fill: string;
}

/** One bar split by value, for a whole that legend rows below it explain. */
export default function SplitBar({ parts }: { parts: SplitPart[] }) {
  return (
    <div aria-hidden="true" className="mb-2 flex h-7 gap-0.5">
      {parts
        .filter((part) => part.value > 0)
        .map((part) => (
          <i
            key={part.key}
            style={{ "--v": part.value } as CSSProperties}
            className={`flex-[var(--v)_0_0] rounded-[4px] ${part.fill}`}
          />
        ))}
    </div>
  );
}
