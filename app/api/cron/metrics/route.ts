import { type NextRequest, NextResponse } from "next/server";
import { alertOnFailure } from "@/lib/alert";
import { saveDailySnapshot } from "@/lib/services/metrics";

/** Called once a day by Vercel Cron; the schedule is in vercel.json. */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await saveDailySnapshot();
  } catch (err) {
    await alertOnFailure("Daily snapshot failed", err);
    return NextResponse.json({ error: "Daily snapshot failed" }, { status: 500 });
  }
  return NextResponse.json({ saved: true });
}
