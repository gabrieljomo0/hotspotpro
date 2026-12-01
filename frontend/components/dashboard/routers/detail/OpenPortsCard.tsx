"use client";

// Open a port: take one of the router's hotspot ports off the captive portal for a while, so whatever is
// plugged in gets internet with no login. Made for setting up access points that need their maker's
// cloud (Ruijie, Cudy, TP-Link Omada…): the AP gets an address from 192.168.77.x and reaches the cloud.
// The port goes back onto the hotspot when closed, or by itself when the chosen time runs out.

import { useEffect, useState } from "react";
import { AlertTriangle, DoorClosed, DoorOpen, Timer } from "lucide-react";

import type { RouterInfo } from "@/components/dashboard/data/dashboard-data";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { portChoices } from "@/components/dashboard/routers/detail/router-settings/settingsScript";

const DURATIONS = [
  { label: "1 hour", ms: 3_600_000 },
  { label: "4 hours", ms: 4 * 3_600_000 },
  { label: "24 hours", ms: 24 * 3_600_000 },
  { label: "Until I close it", ms: 0 },
];

function left(ms: number) {
  const m = Math.max(0, Math.round(ms / 60000));
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min left` : `${m} min left`;
}

export function OpenPortsCard({ router }: { router: RouterInfo }) {
  const { updateRouterDetails, showToast } = useDashboard();
  const [now, setNow] = useState(0);
  const [duration, setDuration] = useState(DURATIONS[0].ms);
  useEffect(() => {
    const first = setTimeout(() => setNow(Date.now()), 0);
    const tick = setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(tick);
    };
  }, []);

  const wan = router.wanInterface || "ether1";
  const ports = portChoices(router).filter((p) => p !== wan);
  const open = (router.openPorts ?? []).filter((o) => !o.untilMs || !now || o.untilMs > now);
  const isOpen = (p: string) => open.find((o) => o.port === p);

  function openPort(port: string) {
    const ok = window.confirm(
      `Open ${port} for free internet (no login)?\n\nEverything plugged into ${port} gets internet without a voucher, including customers on an access point there, until you close it${duration ? " or the time runs out" : ""}.`,
    );
    if (!ok) return;
    // Runs on the Open click, not while drawing.
    // eslint-disable-next-line react-hooks/purity
    const untilMs = duration ? Date.now() + duration : null;
    updateRouterDetails(router.ip, { openPorts: [...open.filter((o) => o.port !== port), { port, untilMs }] });
    showToast(`${port} opens on the router's next check-in (about 10 seconds).`);
  }

  function closePort(port: string) {
    updateRouterDetails(router.ip, { openPorts: open.filter((o) => o.port !== port) });
    showToast(`${port} goes back on the hotspot on the next check-in.`);
  }

  return (
    <section data-testid="open-ports" className="rounded-2xl border border-[#e6e6e6] bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <h3 className="flex items-center gap-2 text-base font-bold text-[#1a1a1a]">
            <DoorOpen size={17} /> Open a port (free internet, no login)
          </h3>
          <p className="mt-1 text-sm text-[#737373]">
            For setting up an access point through its cloud (Ruijie, Cudy, TP-Link Omada…). While a port is open it is off the captive portal: whatever is
            plugged in gets internet straight away from 192.168.77.x, so the AP can reach its cloud. Close it when you are done and the port goes back to the
            login page.
          </p>
        </div>
        <label className="flex items-center gap-2 text-xs font-semibold text-[#525252]">
          <Timer size={14} /> Open for
          <select data-testid="open-port-duration" value={duration} onChange={(e) => setDuration(Number(e.target.value))} className="rounded-lg border border-[#d4d4d4] px-2 py-1.5 text-sm">
            {DURATIONS.map((d) => (
              <option key={d.label} value={d.ms}>
                {d.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {ports.map((p) => {
          const o = isOpen(p);
          return (
            <div key={p} data-testid={`port-${p}`} className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 ${o ? "border-[#fcd34d] bg-[#fffbeb]" : "border-[#e6e6e6]"}`}>
              <div>
                <p className="text-sm font-bold text-[#1a1a1a]">{p}</p>
                <p className={`text-xs font-semibold ${o ? "text-[#b45309]" : "text-[#737373]"}`}>
                  {o ? (o.untilMs ? `Open · ${now ? left(o.untilMs - now) : ""}` : "Open until you close it") : "Hotspot (login page)"}
                </p>
              </div>
              {o ? (
                <button type="button" data-testid={`close-${p}`} onClick={() => closePort(p)} className="inline-flex items-center gap-1 rounded-lg bg-[#1a1a1a] px-3 py-1.5 text-xs font-bold text-white">
                  <DoorClosed size={13} /> Close
                </button>
              ) : (
                <button type="button" data-testid={`open-${p}`} onClick={() => openPort(p)} className="inline-flex items-center gap-1 rounded-lg border border-[#1a1a1a] px-3 py-1.5 text-xs font-bold text-[#1a1a1a] hover:bg-[#f4f4f4]">
                  <DoorOpen size={13} /> Open
                </button>
              )}
            </div>
          );
        })}
      </div>

      {open.length > 0 && (
        <p className="mt-3 flex items-start gap-2 rounded-xl border border-[#fde68a] bg-[#fffbeb] p-3 text-xs text-[#92400e]">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          While a port is open, anyone connected through it uses the internet free. To keep an AP itself online for good but still show customers the login
          page, add its MAC under Advanced → Basic Network → Use Cudy access points (works for any AP brand), then close the port.
        </p>
      )}
      <p className="mt-3 text-xs text-[#a3a3a3]">The internet (WAN) port {wan} is not listed. Changes reach the router on its next check-in.</p>
    </section>
  );
}
