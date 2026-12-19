"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/drivers", label: "Drivers" },
  { href: "/admin/revenue", label: "Revenue" },
  { href: "/admin/usage", label: "Usage" },
];

export default function AdminTabs() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Admin sections"
      className="flex gap-0.5 rounded-full bg-surface-raised p-1 max-[67.5em]:col-span-full max-[67.5em]:row-start-2 max-[67.5em]:rounded-[26px] max-[42.5em]:flex-wrap"
    >
      {TABS.map(({ href, label }) => (
        <Link
          key={href}
          href={href}
          aria-current={pathname === href ? "page" : undefined}
          className="flex min-h-11 items-center justify-center rounded-full px-5 text-sm font-medium text-text-secondary transition-[color,background-color] hover:bg-border hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent aria-[current]:bg-accent-fill aria-[current]:text-accent-ink max-[67.5em]:flex-1 max-[42.5em]:px-1.5 max-[22em]:basis-[45%]"
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
