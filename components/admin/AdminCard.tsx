import type { ReactNode } from "react";
import AdminIcon, { type AdminIconName } from "@/components/admin/AdminIcon";

export const CARD =
  "flex min-w-0 flex-col rounded-card bg-surface px-6 pt-5 pb-6 shadow-md max-[42.5em]:p-4";
export const CARD_TITLE = "text-base leading-[1.3] font-semibold tracking-[-0.015em]";

interface AdminCardProps {
  title: string;
  subtitle?: string;
  icon: AdminIconName;
  children: ReactNode;
}

export default function AdminCard({ title, subtitle, icon, children }: AdminCardProps) {
  return (
    <section className={CARD}>
      <div className="mb-5 flex items-center gap-3">
        <span className="grid size-10.5 flex-none place-items-center rounded-full bg-surface-raised text-accent">
          <AdminIcon name={icon} />
        </span>
        <div className="min-w-0">
          <h2 className={CARD_TITLE}>{title}</h2>
          {subtitle && <p className="text-[13px] text-muted">{subtitle}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}
