import { formatFreshness } from "@/lib/admin-format";
import { getLastSnapshot } from "@/lib/services/metrics";

interface AdminPageHeadProps {
  title: string;
  description: string;
}

export default async function AdminPageHead({ title, description }: AdminPageHeadProps) {
  const lastSnapshot = await getLastSnapshot();

  return (
    <div className="px-1 pt-8 pb-5 max-[42.5em]:pt-6">
      <h1 className="text-[28px] leading-[1.15] font-semibold tracking-[-0.03em]">{title}</h1>
      <p className="mt-1.5 text-sm text-text-secondary">{description}</p>
      <p className="mt-1.5 text-[13px] text-text-secondary">
        {formatFreshness(new Date(), lastSnapshot)}
      </p>
    </div>
  );
}
