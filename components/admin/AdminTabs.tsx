"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { parsePeriod } from "@/lib/admin-period";

const TABS = [
  { href: "/admin", label: "Overview", hasPeriod: true },
  { href: "/admin/drivers", label: "Drivers" },
  { href: "/admin/revenue", label: "Revenue", hasPeriod: true },
  { href: "/admin/usage", label: "Usage", hasPeriod: true },
];

export default function AdminTabs() {
  const pathname = usePathname();
  const values = useSearchParams().getAll("period");
  const period = parsePeriod(values.length > 1 ? values : values[0]);
  // Keeps the chosen period when moving between tabs that have the control.
  const query = period === "30" ? "" : `?period=${period}`;

  return (
    <nav
      aria-label="Admin sections"
      className="flex gap-0.5 rounded-full bg-surface-raised p-1 max-[67.5em]:col-span-full max-[67.5em]:row-start-2 max-[67.5em]:rounded-[26px] max-[42.5em]:flex-wrap"
    >
      {TABS.map(({ href, label, hasPeriod }) => (
        <Link
          key={href}
          href={hasPeriod ? `${href}${query}` : href}
          aria-current={pathname === href ? "page" : undefined}
          className="flex min-h-11 items-center justify-center rounded-full px-5 text-sm font-medium text-text-secondary transition-[color,background-color] hover:bg-border hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent aria-[current]:bg-accent-fill aria-[current]:text-accent-ink max-[67.5em]:flex-1 max-[42.5em]:px-1.5 max-[22em]:basis-[45%]"
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
