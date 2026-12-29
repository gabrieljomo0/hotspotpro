"use client";

import { Download } from "lucide-react";
import { useEffect, useState } from "react";

import { OPEN_INSTALL, isInstalledApp } from "@/components/InstallAppButton";

/** "Install app" in the account menu: always there, also after the bar at the bottom was closed. */
export function InstallMenuItem({ onPick, className, size = 16 }: { onPick: () => void; className: string; size?: number }) {
  const [show, setShow] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- only the browser knows whether this is the installed app
  useEffect(() => setShow(!isInstalledApp()), []);
  if (!show) return null;
  return (
    <button
      type="button"
      data-testid="menu-install"
      className={className}
      onClick={() => {
        // Sent inside the tap: browsers only show their Install box as the answer to one.
        window.dispatchEvent(new Event(OPEN_INSTALL));
        onPick();
      }}
    >
      <Download size={size} /> Install app
    </button>
  );
}
