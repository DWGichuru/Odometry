import type { AiCallKind } from "@/generated/prisma/client";
import { formatRate } from "@/lib/admin-growth";
import { formatCost, formatSeconds, type AiKindUse, type AiUse } from "@/lib/ai-usage";

const KINDS: { kind: AiCallKind; label: string }[] = [
  { kind: "ODOMETER", label: "Odometer" },
  { kind: "SCREENSHOT", label: "Screenshot" },
  { kind: "INSIGHT", label: "Insight" },
];

const ROWS: { label: string; value: (use: AiKindUse) => string }[] = [
  { label: "Worked", value: (use) => formatRate(use.worked) },
  { label: "Needs checking", value: (use) => formatRate(use.needsChecking) },
  { label: "Not usable", value: (use) => formatRate(use.notUsable) },
  { label: "OpenAI failed", value: (use) => formatRate(use.openAiFailed) },
  { label: "Typical time", value: (use) => formatSeconds(use.medianMs) },
  { label: "Slowest 5%", value: (use) => formatSeconds(use.p95Ms) },
  { label: "Cost per request", value: (use) => formatCost(use.costPerRequest) },
];

const HEAD = "pb-[11px] pl-4 text-right font-medium first:pl-0 first:text-left";
const ROW_HEAD = "border-t border-border-light py-[11px] text-left font-medium whitespace-nowrap";
const CELL = "border-t border-border-light py-[11px] pl-4 text-right";

export default function AiUseTable({ byKind }: { byKind: AiUse["byKind"] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm tabular-nums">
        <thead>
          <tr className="text-[13px] text-muted">
            <th scope="col" className={HEAD}>Last 30 days</th>
            {KINDS.map(({ kind, label }) => (
              <th key={kind} scope="col" className={HEAD}>{label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row" className={ROW_HEAD}>Requests</th>
            {KINDS.map(({ kind }) => (
              <td key={kind} className={`${CELL} font-semibold`}>
                {byKind[kind].requests.toLocaleString("en-US")}
              </td>
            ))}
          </tr>
          {ROWS.map(({ label, value }) => (
            <tr key={label}>
              <th scope="row" className={ROW_HEAD}>{label}</th>
              {KINDS.map(({ kind }) =>
                byKind[kind].requests === 0 ? (
                  <td key={kind} className={`${CELL} text-muted`}>-</td>
                ) : (
                  <td key={kind} className={`${CELL} font-semibold`}>{value(byKind[kind])}</td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
