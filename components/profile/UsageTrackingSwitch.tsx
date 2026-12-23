"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { updateUsageTracking } from "@/actions/profile";

export default function UsageTrackingSwitch({ enabled }: { enabled: boolean }) {
  const [on, setOn] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function toggle() {
    const next = !on;
    setOn(next);
    setError(null);
    startTransition(async () => {
      try {
        const result = await updateUsageTracking(next);
        if ("error" in result) throw new Error(result.error);
      } catch {
        setOn(!next);
        setError("Couldn't save that. Try again.");
      }
    });
  }

  return (
    <div className="mt-5 overflow-hidden rounded-lg border border-border bg-surface shadow-md">
      <div className="flex items-start justify-between gap-4 px-4 py-3.5">
        <div>
          <span id="usage-tracking-label" className="block text-[14px] font-semibold text-text-secondary">
            Usage records
          </span>
          <span id="usage-tracking-help" className="mt-1 block text-[12.5px] leading-snug text-muted">
            Lets us see which features you use and where things go wrong. Never your earnings,
            readings, or photos.{" "}
            <Link href="/privacy#collect" className="text-accent underline underline-offset-2">
              Privacy policy
            </Link>
          </span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-labelledby="usage-tracking-label"
          aria-describedby="usage-tracking-help"
          disabled={pending}
          onClick={toggle}
          className={`relative mt-0.5 h-[26px] w-[44px] shrink-0 cursor-pointer rounded-full transition-colors disabled:opacity-60 ${
            on ? "bg-accent" : "bg-border"
          }`}
        >
          <span
            className={`absolute top-[3px] left-[3px] h-[20px] w-[20px] rounded-full bg-surface shadow transition-transform ${
              on ? "translate-x-[18px]" : ""
            }`}
          />
        </button>
      </div>
      {error && <p className="px-4 pb-3 text-[12px] font-bold text-danger">{error}</p>}
    </div>
  );
}
