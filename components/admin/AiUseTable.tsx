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

export default function AiUseTable({ byKind }: { byKind: AiUse["byKind"] }) {
  return (
    <table className="w-full text-[13px]">
      <thead>
        <tr className="text-left text-xs text-muted">
          <th scope="col" className="pb-2 font-medium">Last 30 days</th>
          {KINDS.map(({ kind, label }) => (
            <th key={kind} scope="col" className="pb-2 text-right font-medium">{label}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        <tr className="border-t border-border">
          <th scope="row" className="py-2 text-left font-medium">Requests</th>
          {KINDS.map(({ kind }) => (
            <td key={kind} className="py-2 text-right font-semibold tabular-nums">
              {byKind[kind].requests.toLocaleString("en-US")}
            </td>
          ))}
        </tr>
        {ROWS.map(({ label, value }) => (
          <tr key={label} className="border-t border-border">
            <th scope="row" className="py-2 text-left font-medium">{label}</th>
            {KINDS.map(({ kind }) =>
              byKind[kind].requests === 0 ? (
                <td key={kind} className="py-2 text-right text-muted">-</td>
              ) : (
                <td key={kind} className="py-2 text-right font-semibold tabular-nums">
                  {value(byKind[kind])}
                </td>
              ),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
