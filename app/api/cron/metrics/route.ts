import { type NextRequest, NextResponse } from "next/server";
import { alertOnFailure } from "@/lib/alert";
import { saveAiTotals } from "@/lib/services/ai-usage";
import { saveDailySnapshot } from "@/lib/services/metrics";

const JOBS = [
  { name: "Daily snapshot", run: saveDailySnapshot },
  { name: "Daily AI totals", run: saveAiTotals },
];

/** Called once a day by Vercel Cron; the schedule is in vercel.json. */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const failed: string[] = [];
  for (const { name, run } of JOBS) {
    try {
      await run();
    } catch (err) {
      failed.push(name);
      await alertOnFailure(`${name} failed`, err);
    }
  }

  if (failed.length > 0) {
    return NextResponse.json({ error: `Failed: ${failed.join(", ")}` }, { status: 500 });
  }
  return NextResponse.json({ saved: true });
}
