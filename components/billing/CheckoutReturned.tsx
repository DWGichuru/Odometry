"use client";

import { useEffect } from "react";
import { sendEvent } from "@/lib/events/visit";

/** Records how the driver came back from Stripe's checkout page. */
export default function CheckoutReturned() {
  useEffect(() => {
    const result = new URLSearchParams(window.location.search).get("checkout");
    if (result !== "success" && result !== "canceled") return;
    sendEvent("checkout_returned", { result });
    // Without the query, a reload doesn't count the same return twice.
    window.history.replaceState(window.history.state, "", window.location.pathname);
  }, []);

  return null;
}
