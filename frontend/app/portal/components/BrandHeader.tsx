"use client";

import { Wifi } from "lucide-react";

export function BrandHeader() {
  return (
    <div className="text-center">
      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-soft">
        <Wifi
          size={35}
          strokeWidth={3}
          className="text-link"
        />
      </div>

      <h1 className="mt-3 text-3xl font-black tracking-tight text-link">
        Hotspot
        <span className="text-link">
          Pro
        </span>
      </h1>

      <p className="mt-1 text-sm text-muted">
        Fast. Secure. Reliable Internet
      </p>
    </div>
  );
}

