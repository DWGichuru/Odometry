"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { sendPageView } from "@/lib/events/visit";

export default function PageViews() {
  const pathname = usePathname();

  useEffect(() => {
    sendPageView(pathname);
  }, [pathname]);

  return null;
}
