"use client";

import { usePathname } from "next/navigation";
import BottomNav from "@/components/layout/BottomNav";
import ConnectionStatus from "@/components/layout/ConnectionStatus";
import PageViews from "@/components/layout/PageViews";
import ServiceWorkerRegistration from "@/components/layout/ServiceWorkerRegistration";
import InstallPromptProvider from "@/components/pwa/InstallPromptProvider";
import type { ReactNode } from "react";

interface AppShellProps {
  children: ReactNode;
  authenticated: boolean;
}

export default function AppShell({ children, authenticated }: AppShellProps) {
  const pathname = usePathname();
  const showNav = pathname !== "/" && pathname !== "/privacy";

  return (
    <InstallPromptProvider>
      <ServiceWorkerRegistration />
      <PageViews />
      <ConnectionStatus />
      <main
        className={`flex-1 pt-[env(safe-area-inset-top,0px)] ${showNav && authenticated ? "pb-[calc(4rem+env(safe-area-inset-bottom,0px))] [body:has(.admin)_&]:pb-0" : ""}`}
      >
        {children}
      </main>
      {/* Hidden by the admin frame, not by URL, so a non-admin's 404 looks like any other. */}
      {showNav && (
        <div className="[body:has(.admin)_&]:hidden">
          <BottomNav authenticated={authenticated} />
        </div>
      )}
    </InstallPromptProvider>
  );
}
