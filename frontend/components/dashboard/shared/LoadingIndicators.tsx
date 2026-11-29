"use client";

import { Loader2 } from "lucide-react";

/** A small spinning circle, for "working on it" next to a label. */
export function Spinner({ size = 16, className = "" }: { size?: number; className?: string }) {
  return <Loader2 size={size} className={`shrink-0 animate-spin text-[#1a1a1a] ${className}`} aria-hidden />;
}

/** A thin bar with a block sliding across it, for waits of unknown length. */
export function MovingBar({ className = "" }: { className?: string }) {
  return (
    <div className={`relative h-1.5 w-full overflow-hidden rounded-full bg-[#ececec] ${className}`} role="progressbar" aria-label="Loading">
      <style>{`@keyframes hp-moving-bar { 0% { left: -35%; } 100% { left: 100%; } }`}</style>
      <span className="absolute top-0 h-full w-1/3 rounded-full bg-[#1a1a1a]" style={{ animation: "hp-moving-bar 1.2s ease-in-out infinite" }} />
    </div>
  );
}
