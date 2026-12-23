import { type NextRequest, NextResponse } from "next/server";
import { alertOnFailure } from "@/lib/alert";
import { pruneAppEvents } from "@/lib/events/prune";
import { saveAiTotals } from "@/lib/services/ai-usage";
import { saveDailySnapshot } from "@/lib/services/metrics";
import { syncStripeMetrics } from "@/lib/services/stripe-metrics";

const JOBS = [
  { name: "Daily snapshot", failure: "Daily snapshot failed", run: saveDailySnapshot },
  { name: "Daily AI totals", failure: "Daily AI totals failed", run: saveAiTotals },
  { name: "Stripe metrics", failure: "Stripe metrics failed", run: syncStripeMetrics },
  { name: "Usage record pruning", failure: "Usage record pruning failed", run: pruneAppEvents },
] as const;

/** Called once a day by Vercel Cron; the schedule is in vercel.json. */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const failed: string[] = [];
  for (const { name, failure, run } of JOBS) {
    try {
      await run();
    } catch (err) {
      failed.push(name);
      await alertOnFailure(failure, err);
    }
  }

  if (failed.length > 0) {
    return NextResponse.json({ error: `Failed: ${failed.join(", ")}` }, { status: 500 });
  }
  return NextResponse.json({ saved: true });
}
