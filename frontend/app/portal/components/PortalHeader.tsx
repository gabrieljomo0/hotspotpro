"use client";

import { Wifi, Headphones } from "lucide-react";

export function PortalHeader() {
  return (
    <header className="border-b border-line-strong bg-soft">
      <div className="flex h-16 items-center justify-between px-5">
        <div className="flex items-center gap-3">
          <Wifi
            size={28}
            strokeWidth={3}
            className="text-link"
          />

          <div>
            <p className="text-base font-black text-link">
              Hotspot
              <span className="text-link">
                Pro
              </span>
            </p>

            <p className="text-[10px] text-muted">
              WiFi Portal
            </p>
          </div>
        </div>

        <a
          href="tel:+233241234567"
          className="flex items-center gap-2 rounded-lg border border-line-strong px-3 py-2 text-xs font-semibold text-link transition hover:border-focus hover:text-link"
        >
          <Headphones size={15} />
          Support
        </a>
      </div>
    </header>
  );
}

