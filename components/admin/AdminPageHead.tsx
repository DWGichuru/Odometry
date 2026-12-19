import type { ReactNode } from "react";
import AdminIcon from "@/components/admin/AdminIcon";
import { formatFreshness, lateSnapshotNotice } from "@/lib/admin-format";
import { routeContext } from "@/lib/errors";
import { recordError } from "@/lib/services/errors";
import { getLastSnapshot } from "@/lib/services/metrics";

interface AdminPageHeadProps {
  title: string;
  description: string;
  /** A control for the whole page, shown beside the heading. */
  children?: ReactNode;
}

async function loadLastSnapshot(): Promise<Date | null | undefined> {
  try {
    return await getLastSnapshot();
  } catch (err) {
    console.error(err);
    await recordError(routeContext("render", "/admin"), err);
    return undefined;
  }
}

export default async function AdminPageHead({ title, description, children }: AdminPageHeadProps) {
  const lastSnapshot = await loadLastSnapshot();
  const now = new Date();
  const lateNotice = lastSnapshot ? lateSnapshotNotice(now, lastSnapshot) : null;

  return (
    <>
      <div className="flex items-end justify-between gap-6 px-1 pt-8 pb-5 max-[42.5em]:block max-[42.5em]:pt-6">
        <div>
          <h1 className="text-[28px] leading-[1.15] font-semibold tracking-[-0.03em]">{title}</h1>
          <p className="mt-1.5 text-sm text-text-secondary">{description}</p>
          <p className="mt-1.5 text-[13px] text-text-secondary">
            {formatFreshness(now, lastSnapshot)}
          </p>
        </div>
        {children}
      </div>
      {lateNotice && (
        <div className="mb-4 flex items-start gap-3 rounded-card bg-warning-muted px-5 py-4 text-sm max-[42.5em]:mb-3">
          <AdminIcon name="alert" className="size-5 stroke-2 text-warning-text" />
          <p>
            <strong className="block font-semibold">{lateNotice}</strong>
            Saved daily history has a gap. Check the daily job.
          </p>
        </div>
      )}
    </>
  );
}
