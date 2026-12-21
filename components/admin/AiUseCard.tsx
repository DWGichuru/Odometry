import AdminCard from "@/components/admin/AdminCard";
import AiUseTable from "@/components/admin/AiUseTable";
import Facts from "@/components/admin/Facts";
import { MONTHLY_DAYS } from "@/lib/admin-engagement";
import { formatDay } from "@/lib/admin-format";
import { formatCost } from "@/lib/ai-usage";
import { getEngagementStats } from "@/lib/services/admin-engagement";
import { getAiUse } from "@/lib/services/ai-usage";

export const AI_USE_TITLE = "AI use";

export default async function AiUseCard() {
  const [aiUse, engagement] = await Promise.all([getAiUse(), getEngagementStats(0)]);
  const costPerDriver =
    aiUse.costUsd !== null && engagement.monthly > 0 ? aiUse.costUsd / engagement.monthly : null;

  return (
    <AdminCard title={AI_USE_TITLE} subtitle={`Last ${MONTHLY_DAYS} days (UTC)`} icon="chip">
      <h3 className="mb-3 text-[15px] font-semibold">AI requests</h3>
      <AiUseTable byKind={aiUse.byKind} />
      <Facts
        facts={[
          { label: "Estimated AI cost", value: formatCost(aiUse.costUsd) },
          {
            label: "AI cost per active driver",
            detail: `Drivers who logged a shift in the last ${MONTHLY_DAYS} days`,
            value: formatCost(costPerDriver),
          },
          {
            label: "Internal AI cost",
            detail: "Admin, demo, and test accounts",
            value: formatCost(aiUse.internalCostUsd),
          },
        ]}
      />
      <p className="max-w-[75ch] pt-4 text-[13px] text-muted">
        {aiUse.firstDay
          ? `First request in this period: ${formatDay(aiUse.firstDay)} (UTC). `
          : "No requests in this period. "}
        Worked means the answer looked complete, not that it was right. Costs are estimates from
        OpenAI&rsquo;s list prices.
        {aiUse.withoutCost > 0 &&
          ` Answered requests missing from the costs: ${aiUse.withoutCost.toLocaleString("en-US")}.`}
      </p>
    </AdminCard>
  );
}
