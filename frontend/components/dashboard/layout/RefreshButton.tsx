"use client";

// The round-arrow button in every dashboard's top bar (business, agent, super admin).
// It saves anything still waiting to be sent, then loads the page again, so every figure,
// list and chart on screen is fetched fresh from the server.

import { RefreshCw } from "lucide-react";
import { useState } from "react";

import { flushSaves } from "@/components/dashboard/context/syncClient";

export function RefreshButton({ size = 20, className = "" }: { size?: number; className?: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      data-testid="refresh-page"
      aria-label="Refresh"
      title="Refresh: load the latest data"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        flushSaves();
        // A moment for the last save to leave before the page goes away.
        setTimeout(() => window.location.reload(), 250);
      }}
      className={`relative rounded-lg p-2 text-ink-2 transition hover:bg-soft disabled:opacity-60 ${className}`}
    >
      <RefreshCw size={size} className={busy ? "animate-spin" : ""} />
    </button>
  );
}
