"use client";

// Pause internet (My Network, for owners of a business set up for them): pick a router, then pause the whole router, the hotspot bridge, the LAN bridge, or any
// ports / Wi-Fi radios. Resume brings the internet back. The router itself stays on and keeps checking in.
//  - Whole router: the router's Disconnect switch (everyone, new logins refused).
//  - Hotspot bridge: the Pause switch (customers' traffic held, they stay signed in).
//  - LAN bridge and single ports: blocked on the router at its next check-in; devices keep their address
//    and can still reach the router.

import { useState } from "react";
import { Router as RouterIcon } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { isLoginDevice } from "@/components/dashboard/routers/deviceBrands";
import { PauseInternetPanel, pausedList } from "@/components/dashboard/routers/PauseInternetPanel";

export default function PauseInternetPage() {
  // Only a MikroTik can be told to pause; other brands run their login by themselves.
  const routers = useDashboard().routers.filter((r) => !isLoginDevice(r));
  const [selectedIp, setSelectedIp] = useState<string | null>(null);
  const router = routers.find((r) => r.ip === (selectedIp ?? routers[0]?.ip)) ?? null;

  return (
    <section className="space-y-5">
      <div>
        <h1 className="text-3xl font-black text-ink">Pause internet</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          Pick a router, then pause its internet: the whole router, the hotspot bridge, the LAN bridge, or any ports you choose. Resume brings internet back. The router stays on.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-[320px_1fr]">
        <div className="overflow-hidden rounded-2xl border border-line bg-surface">
          {routers.length === 0 && <p className="p-5 text-sm text-faint">No MikroTik router yet. Only a MikroTik can be paused from here.</p>}
          {routers.map((r) => {
            const active = r.ip === router?.ip;
            const p = pausedList(r);
            return (
              <button
                key={r.ip}
                type="button"
                data-testid="pause-router"
                onClick={() => setSelectedIp(r.ip)}
                className={`flex w-full items-start gap-3 border-b border-line-soft px-4 py-4 text-left last:border-b-0 ${active ? "bg-soft-2" : "hover:bg-soft-2"}`}
              >
                <span className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg bg-tint text-link">
                  <RouterIcon size={16} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-base font-bold text-ink">{r.name.split(" (")[0]}</span>
                    <span className="rounded-full bg-tint px-2 py-0.5 text-[10px] font-bold text-link">MIKROTIK</span>
                  </span>
                  <span className={`text-xs ${p.length ? "font-semibold text-[#b91c1c]" : "text-muted"}`}>{p.length ? `Paused: ${p.join(", ")}` : r.status}</span>
                </span>
              </button>
            );
          })}
        </div>

        {router && <PauseInternetPanel key={router.ip} router={router} />}
      </div>
    </section>
  );
}
