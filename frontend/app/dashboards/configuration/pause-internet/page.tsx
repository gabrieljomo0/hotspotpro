"use client";

// Pause internet: pick a router, then pause the whole router, the hotspot bridge, the LAN bridge, or any
// ports / Wi-Fi radios. Resume brings the internet back. The router itself stays on and keeps checking in.
//  - Whole router: the router's Disconnect switch (everyone, new logins refused).
//  - Hotspot bridge: the Pause switch (customers' traffic held, they stay signed in).
//  - LAN bridge and single ports: blocked on the router at its next check-in; devices keep their address
//    and can still reach the router.

import { useState } from "react";
import { Lock, LockOpen, Pause, Play, Router as RouterIcon } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import type { RouterInfo } from "@/components/dashboard/data/dashboard-data";
import { portChoices } from "@/components/dashboard/routers/detail/router-settings/settingsScript";

type Target = "whole" | "hotspot" | "lan" | string;

function lanPortsOf(router: RouterInfo) {
  const wan = router.wanInterface || "ether1";
  const ethers = portChoices(router).filter((p) => p.startsWith("ether") && p !== wan);
  const lan = new Set<string>();
  if (router.managementPort) lan.add(router.managementPort);
  if (router.lastPortFree !== false && ethers.length) lan.add(ethers[ethers.length - 1]);
  return lan;
}

function portsOf(router: RouterInfo) {
  const wan = router.wanInterface || "ether1";
  const ports = portChoices(router).filter((p) => p !== wan);
  if (router.hasWireless !== false) ports.push("wifi1", "wifi2");
  return ports;
}

function pausedList(router: RouterInfo): string[] {
  return [
    ...(router.disconnected ? ["Whole router"] : []),
    ...(router.paused ? ["Hotspot bridge"] : []),
    ...(router.pauseLan ? ["LAN bridge"] : []),
    ...(router.pausedPorts ?? []),
  ];
}

export default function PauseInternetPage() {
  const { routers, updateRouterDetails, toggleRouterPaused, toggleRouterConnection, showToast } = useDashboard();
  const [selectedIp, setSelectedIp] = useState<string | null>(null);
  const [targets, setTargets] = useState<Target[]>(["whole"]);
  const router = routers.find((r) => r.ip === (selectedIp ?? routers[0]?.ip)) ?? null;
  const paused = router ? pausedList(router) : [];
  const lanPorts = router ? lanPortsOf(router) : new Set<string>();

  function toggleTarget(t: Target) {
    setTargets((current) => {
      if (t === "whole") return ["whole"];
      const rest = current.filter((x) => x !== "whole");
      return rest.includes(t) ? rest.filter((x) => x !== t) : [...rest, t];
    });
  }

  function pause() {
    if (!router || targets.length === 0) return;
    const names = targets.map((t) => (t === "whole" ? "the whole router" : t === "hotspot" ? "the hotspot bridge" : t === "lan" ? "the LAN bridge" : t));
    if (!window.confirm(`Pause internet on ${router.name.split(" (")[0]}: ${names.join(", ")}?\n\nDevices there lose the internet until you press Resume. The router stays on.`)) return;
    if (targets.includes("whole")) {
      if (!router.disconnected) toggleRouterConnection(router.ip);
      return;
    }
    if (targets.includes("hotspot") && !router.paused) toggleRouterPaused(router.ip);
    const ports = targets.filter((t) => t !== "hotspot" && t !== "lan");
    const lan = targets.includes("lan");
    if (lan || ports.length) {
      updateRouterDetails(router.ip, {
        ...(lan ? { pauseLan: true } : {}),
        ...(ports.length ? { pausedPorts: [...new Set([...(router.pausedPorts ?? []), ...ports])] } : {}),
      });
      showToast(`Internet paused on ${[lan ? "the LAN bridge" : "", ...ports].filter(Boolean).join(", ")}. It takes effect on the router's next check-in.`);
    }
  }

  function resume(only?: string) {
    if (!router) return;
    const all = !only;
    if ((all || only === "Whole router") && router.disconnected) toggleRouterConnection(router.ip);
    if ((all || only === "Hotspot bridge") && router.paused) toggleRouterPaused(router.ip);
    const patch: Partial<RouterInfo> = {};
    if ((all || only === "LAN bridge") && router.pauseLan) patch.pauseLan = false;
    if (all) patch.pausedPorts = [];
    else if (only && (router.pausedPorts ?? []).includes(only)) patch.pausedPorts = (router.pausedPorts ?? []).filter((p) => p !== only);
    if (Object.keys(patch).length) {
      updateRouterDetails(router.ip, patch);
      showToast(`Internet resumes on ${all ? "everything paused" : only} at the router's next check-in.`);
    }
  }

  const chip = (t: Target, label: string, extra?: string, isPaused?: boolean) => {
    const on = targets.includes(t);
    return (
      <button
        key={t}
        type="button"
        data-testid={`pause-target-${t}`}
        onClick={() => toggleTarget(t)}
        className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition ${
          on ? "border-[#1a1a1a] bg-[#1a1a1a] text-white" : isPaused ? "border-[#fca5a5] bg-[#fef2f2] text-[#b91c1c]" : "border-[#e6e6e6] bg-white text-[#1a1a1a] hover:bg-[#f7f7f7]"
        }`}
      >
        {label}
        {extra && <span className={`text-[10px] font-bold ${on ? "text-white" : "text-[#15803d]"}`}>{extra}</span>}
        {isPaused && <Pause size={11} />}
      </button>
    );
  };

  return (
    <section className="space-y-5">
      <div>
        <h1 className="text-3xl font-black text-[#1a1a1a]">Pause internet</h1>
        <p className="mt-1 max-w-2xl text-sm text-[#737373]">
          Pick a router, then pause the whole router, the hotspot bridge, the LAN bridge, or any ports you choose. Resume brings internet back. The router stays on.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-[320px_1fr]">
        <div className="overflow-hidden rounded-2xl border border-[#e6e6e6] bg-white">
          {routers.length === 0 && <p className="p-5 text-sm text-[#a3a3a3]">No routers yet.</p>}
          {routers.map((r) => {
            const active = r.ip === router?.ip;
            const p = pausedList(r);
            return (
              <button
                key={r.ip}
                type="button"
                data-testid="pause-router"
                onClick={() => setSelectedIp(r.ip)}
                className={`flex w-full items-start gap-3 border-b border-[#f4f4f4] px-4 py-4 text-left last:border-b-0 ${active ? "bg-[#f7f7f7]" : "hover:bg-[#fafafa]"}`}
              >
                <span className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg bg-[#eff6ff] text-[#2563eb]">
                  <RouterIcon size={16} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-base font-bold text-[#1a1a1a]">{r.name.split(" (")[0]}</span>
                    <span className="rounded-full bg-[#eff6ff] px-2 py-0.5 text-[10px] font-bold text-[#1d4ed8]">MIKROTIK</span>
                  </span>
                  <span className={`text-xs ${p.length ? "font-semibold text-[#b91c1c]" : "text-[#737373]"}`}>{p.length ? `Paused: ${p.join(", ")}` : r.status}</span>
                </span>
              </button>
            );
          })}
        </div>

        {router && (
          <div data-testid="pause-panel" className="rounded-2xl border border-[#e6e6e6] bg-white p-5">
            <div className="flex items-start gap-3">
              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${paused.length ? "bg-[#fef2f2] text-[#b91c1c]" : "bg-[#f4f4f4] text-[#525252]"}`}>
                {paused.length ? <Lock size={20} /> : <LockOpen size={20} />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-base font-bold text-[#1a1a1a]">
                  Pause internet
                  <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${paused.length ? "bg-[#fef2f2] text-[#b91c1c]" : "bg-[#ecfdf3] text-[#15803d]"}`}>{paused.length ? "On" : "Off"}</span>
                </p>
                <p data-testid="pause-state" className="text-sm text-[#1a1a1a]">{paused.length ? `Paused: ${paused.join(", ")}` : "Internet is on"}</p>
                <p className="mt-1 text-sm text-[#737373]">Pause the whole router, the hotspot bridge, the LAN bridge, or single ports. The router stays on and reachable.</p>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                data-testid="pause-go"
                disabled={targets.length === 0}
                onClick={pause}
                className="inline-flex items-center gap-2 rounded-xl bg-[#dc2626] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#b91c1c] disabled:opacity-40"
              >
                <Pause size={15} /> Pause internet
              </button>
              {paused.length > 0 && (
                <button type="button" data-testid="pause-resume" onClick={() => resume()} className="inline-flex items-center gap-2 rounded-xl bg-[#15803d] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#166534]">
                  <Play size={15} /> Resume everything
                </button>
              )}
            </div>

            <div className="mt-5 flex flex-wrap gap-2">
              {chip("whole", "Whole router", undefined, !!router.disconnected)}
              {chip("hotspot", "Hotspot bridge", undefined, !!router.paused)}
              {chip("lan", "LAN bridge", undefined, !!router.pauseLan)}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {portsOf(router).map((p) => chip(p, p, lanPorts.has(p) ? "LAN" : undefined, (router.pausedPorts ?? []).includes(p)))}
            </div>

            {paused.length > 0 && (
              <div className="mt-5 rounded-xl border border-[#fecaca] bg-[#fef2f2] p-4">
                <p className="text-sm font-bold text-[#991b1b]">Paused now</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {paused.map((p) => (
                    <span key={p} className="inline-flex items-center gap-2 rounded-full border border-[#fca5a5] bg-white px-3 py-1 text-xs font-semibold text-[#b91c1c]">
                      {p}
                      <button type="button" onClick={() => resume(p)} className="font-bold text-[#15803d] hover:underline">
                        Resume
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}

            <p className="mt-4 text-xs text-[#a3a3a3]">
              Whole router also refuses new logins. Hotspot bridge holds customers&apos; traffic but keeps them signed in. LAN bridge and ports keep their addresses and can still
              reach the router. Changes reach the router on its next check-in (about 10 seconds). The internet port ({router.wanInterface || "ether1"}) is not listed.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
