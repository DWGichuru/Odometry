"use client";

import { useState, type ReactNode } from "react";
import AdminHeader from "@/components/admin/AdminHeader";
import { adminThemeCookie, type AdminTheme } from "@/lib/admin-theme";

interface AdminFrameProps {
  children: ReactNode;
  /** Null follows the system setting. */
  initialTheme: AdminTheme | null;
}

export default function AdminFrame({ children, initialTheme }: AdminFrameProps) {
  const [theme, setTheme] = useState(initialTheme);

  function switchTheme() {
    const isDark = theme
      ? theme === "dark"
      : window.matchMedia("(prefers-color-scheme: dark)").matches;
    const next = isDark ? "light" : "dark";
    document.cookie = adminThemeCookie(next);
    setTheme(next);
  }

  // The theme stays off <html>, where it would carry over to driver pages.
  return (
    <div className="admin min-h-dvh" data-theme={theme ?? undefined}>
      <div className="mx-auto w-full max-w-7xl px-6 pt-5 pb-14 max-[42.5em]:px-3 max-[42.5em]:pt-3 max-[42.5em]:pb-10">
        <AdminHeader onSwitchTheme={switchTheme} />
        {children}
      </div>
    </div>
  );
}
