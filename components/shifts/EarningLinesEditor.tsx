"use client";

import { PLATFORM_LABELS } from "@/lib/platform";
import { MAX_EARNING_LINES } from "@/lib/shift-earnings";
import {
  emptyLine,
  lineErrorKey,
  nextUnusedPlatform,
  type EarningLineInput,
  type ShiftEntryErrors,
} from "@/lib/shift-entry";
import { Platform } from "@/types/shift";
import { errorClasses, inputClasses, labelClasses } from "./form-classes";

interface EarningLinesEditorProps {
  lines: EarningLineInput[];
  errors: ShiftEntryErrors;
  moneySymbol: string;
  onChange: (lines: EarningLineInput[]) => void;
  /** Replaces the default "add an empty row", e.g. to read the next screenshot. */
  onAdd?: () => void;
}

export default function EarningLinesEditor({
  lines,
  errors,
  moneySymbol,
  onChange,
  onAdd,
}: EarningLinesEditorProps) {
  const multiple = lines.length > 1;
  const nextPlatform = nextUnusedPlatform(lines);

  function update(index: number, patch: Partial<EarningLineInput>) {
    onChange(lines.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  }

  return (
    <div className="flex flex-col gap-3">
      {lines.map((line, i) => {
        const takenByOthers = new Set(
          lines.filter((_, j) => j !== i).map((l) => l.platform),
        );
        const error = (field: keyof EarningLineInput) => errors[lineErrorKey(i, field)];

        return (
          <fieldset
            key={i}
            className={multiple ? "relative rounded-md border border-border p-3" : undefined}
          >
            {/* Floated so the legend sits inside the bordered box instead of on its edge. */}
            <legend className={`${labelClasses} float-left w-full`}>Platform</legend>
            {multiple && (
              <button
                type="button"
                onClick={() => onChange(lines.filter((_, j) => j !== i))}
                className="absolute top-3 right-3 cursor-pointer text-xs font-medium text-muted transition-colors hover:text-danger"
              >
                Remove {PLATFORM_LABELS[line.platform]}
              </button>
            )}
            <div className="clear-left flex gap-1 rounded-md bg-surface-raised p-1">
              {Object.values(Platform).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => update(i, { platform: p })}
                  disabled={takenByOthers.has(p)}
                  aria-pressed={line.platform === p}
                  className={`flex-1 cursor-pointer rounded-sm py-2 text-[13px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                    line.platform === p
                      ? "bg-surface shadow-sm"
                      : "text-muted hover:text-text-secondary"
                  }`}
                >
                  {PLATFORM_LABELS[p]}
                </button>
              ))}
            </div>
            {error("platform") && <p className={errorClasses}>{error("platform")}</p>}

            <div className="mt-3 grid grid-cols-2 gap-3">
              <div>
                <label htmlFor={`amountEarned-${i}`} className={labelClasses}>
                  Amount earned
                </label>
                <div className="relative">
                  <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[15px] text-muted">
                    {moneySymbol}
                  </span>
                  <input
                    id={`amountEarned-${i}`}
                    inputMode="decimal"
                    placeholder="0.00"
                    value={line.amountEarned}
                    onChange={(e) => update(i, { amountEarned: e.target.value })}
                    className={`${inputClasses} pl-7`}
                  />
                </div>
                {error("amountEarned") && (
                  <p className={errorClasses}>{error("amountEarned")}</p>
                )}
              </div>
              <div>
                <label htmlFor={`tripsCompleted-${i}`} className={labelClasses}>
                  Trips completed
                </label>
                <input
                  id={`tripsCompleted-${i}`}
                  inputMode="numeric"
                  placeholder="0"
                  value={line.tripsCompleted}
                  onChange={(e) => update(i, { tripsCompleted: e.target.value })}
                  className={inputClasses}
                />
                {error("tripsCompleted") && (
                  <p className={errorClasses}>{error("tripsCompleted")}</p>
                )}
              </div>
            </div>
          </fieldset>
        );
      })}

      {errors.lines && <p className={errorClasses}>{errors.lines}</p>}

      {nextPlatform && lines.length < MAX_EARNING_LINES && (
        <button
          type="button"
          onClick={onAdd ?? (() => onChange([...lines, emptyLine(nextPlatform)]))}
          className="cursor-pointer self-start rounded-sm py-1 text-[13px] font-semibold text-accent transition-opacity hover:opacity-80"
        >
          + Add another platform
        </button>
      )}
    </div>
  );
}
