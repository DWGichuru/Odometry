"use client";

import { CARD, CARD_TITLE } from "@/components/admin/AdminCard";
import AdminIcon from "@/components/admin/AdminIcon";

interface FailedCardProps {
  title: string;
  subject: string;
}

export default function FailedCard({ title, subject }: FailedCardProps) {
  return (
    <section className={CARD}>
      <h2 className={CARD_TITLE}>{title}</h2>
      <div
        role="alert"
        className="grid min-h-45 flex-1 place-content-center justify-items-center gap-1 p-5 text-center text-sm"
      >
        <span className="mb-2 grid size-10.5 place-items-center rounded-full bg-danger-muted text-danger-text">
          <AdminIcon name="alert" />
        </span>
        <strong className="font-semibold">Couldn&rsquo;t load {subject}</strong>
        <p className="text-[13px] text-muted">The other cards still work.</p>
        {/* Not router.refresh(): in production it can leave the old content up after the new data arrives. */}
        <button
          type="button"
          aria-label={`Try again to load ${subject}`}
          onClick={() => window.location.reload()}
          className="mt-3 min-h-11 cursor-pointer rounded-full bg-accent-fill px-4.5 text-[13px] font-medium text-accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          Try again
        </button>
      </div>
    </section>
  );
}
