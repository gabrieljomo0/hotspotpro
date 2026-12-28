"use client";

// Pause internet for ONE router. Shown on each router's own page (Pause Internet tab), and on the
// Pause internet page that owners of a managed business see under My Network.
//  - Whole router: the router's Disconnect switch (everyone, new logins refused).
//  - Hotspot bridge: the Pause switch (customers' traffic held, they stay signed in).
//  - LAN bridge and single ports: blocked on the router at its next check-in; devices keep their address
//    and can still reach the router.
// Only this router is touched: every other router keeps its internet.

import { askConfirm } from "@/components/dashboard/shared/askConfirm";
import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, Lock, LockOpen, Pause, Play, WifiOff } from "lucide-react";

import { StatusLight } from "@/components/dashboard/routers/StatusLight";
import { useRouterControl } from "@/components/dashboard/routers/useRouterControl";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import type { RouterInfo } from "@/components/dashboard/data/dashboard-data";
import { portChoices, wirelessChoices } from "@/components/dashboard/routers/detail/router-settings/settingsScript";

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
  return [...portChoices(router).filter((p) => p !== wan), ...wirelessChoices(router)];
}

export function pausedList(router: RouterInfo): string[] {
  return [
    ...(router.disconnected ? ["Whole router"] : []),
    ...(router.paused ? ["Hotspot bridge"] : []),
    ...(router.pauseLan ? ["LAN bridge"] : []),
    ...(router.pausedPorts ?? []),
  ];
}

export function PauseInternetPanel({ router }: { router: RouterInfo }) {
  const { updateRouterDetails, toggleRouterPaused, toggleRouterConnection, showToast } = useDashboard();
  const [targets, setTargets] = useState<Target[]>(["whole"]);
  const paused = pausedList(router);
  const lanPorts = lanPortsOf(router);
  // Live status: the router pulls changes on its check-in (about every 10 s). After a change, show
  // "Sending…" until the router has checked in again, then "Applied on the router".
  const [changedAt, setChangedAt] = useState(0);
  const [now, setNow] = useState(0);
  const { control } = useRouterControl(router.ip, changedAt > 0 && now - changedAt < 60_000 ? 2000 : 10_000);
  const lastCheckInMs = Date.parse(control[router.ip]?.lastCheckInAt ?? "") || 0;
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);
  const routerInContact = lastCheckInMs > 0 && now - lastCheckInMs < 60_000;
  // 1.5 s margin: the change is saved to the server a moment after the click.
  const applied = changedAt > 0 && lastCheckInMs > changedAt + 1500;
  const live =
    changedAt === 0
      ? null
      : applied
        ? "applied"
        : routerInContact || now - changedAt < 15_000
          ? "sending"
          : "offline";

  function toggleTarget(t: Target) {
    setTargets((current) => {
      if (t === "whole") return ["whole"];
      const rest = current.filter((x) => x !== "whole");
      return rest.includes(t) ? rest.filter((x) => x !== t) : [...rest, t];
    });
  }

  async function pause() {
    if (targets.length === 0) return;
    const names = targets.map((t) => (t === "whole" ? "the whole router" : t === "hotspot" ? "the hotspot bridge" : t === "lan" ? "the LAN bridge" : t));
    if (!(await askConfirm(`Pause internet on ${router.name.split(" (")[0]}: ${names.join(", ")}?\n\nDevices on this router lose the internet until you press Resume. Your other routers are not touched. The router stays on.`, "Pause internet"))) return;
    setChangedAt(Date.now());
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
      showToast(`Internet paused on ${[lan ? "the LAN bridge" : "", ...ports].filter(Boolean).join(", ")}. Sending to the router now.`);
    }
  }

  function resume(only?: string) {
    const all = !only;
    setChangedAt(Date.now());
    if ((all || only === "Whole router") && router.disconnected) toggleRouterConnection(router.ip);
    if ((all || only === "Hotspot bridge") && router.paused) toggleRouterPaused(router.ip);
    const patch: Partial<RouterInfo> = {};
    if ((all || only === "LAN bridge") && router.pauseLan) patch.pauseLan = false;
    if (all) patch.pausedPorts = [];
    else if (only && (router.pausedPorts ?? []).includes(only)) patch.pausedPorts = (router.pausedPorts ?? []).filter((p) => p !== only);
    if (Object.keys(patch).length) {
      updateRouterDetails(router.ip, patch);
      showToast(`Resuming internet on ${all ? "everything paused" : only}. Sending to the router now.`);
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
          on ? "border-focus bg-primary text-on-primary" : isPaused ? "border-[#fca5a5] bg-[#fef2f2] text-[#b91c1c]" : "border-line bg-surface text-ink hover:bg-soft-2"
        }`}
      >
        {label}
        {extra && <span className={`text-[10px] font-bold ${on ? "text-white" : "text-[#15803d]"}`}>{extra}</span>}
        {isPaused && <Pause size={11} />}
      </button>
    );
  };

  return (
    <div data-testid="pause-panel" className="rounded-2xl border border-line bg-surface p-5">
      <div className="flex items-start gap-3">
        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${paused.length ? "bg-[#fef2f2] text-[#b91c1c]" : "bg-soft text-ink-2"}`}>
          {paused.length ? <Lock size={20} /> : <LockOpen size={20} />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-base font-bold text-ink">
            Pause internet
            <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${paused.length ? "bg-[#fef2f2] text-[#b91c1c]" : "bg-[#ecfdf3] text-[#15803d]"}`}>{paused.length ? "On" : "Off"}</span>
          </p>
          <p data-testid="pause-state" className="text-sm text-ink">{paused.length ? `Paused: ${paused.join(", ")}` : "Internet is on"}</p>
          {live && (
            <p data-testid="pause-live" data-live={live} className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-ink-2">
              {live === "sending" && (
                <>
                  <Loader2 size={13} className="animate-spin" /> Sending to the router… (within about 10 seconds)
                </>
              )}
              {live === "applied" && (
                <>
                  <CheckCircle2 size={13} style={{ color: "#16a34a" }} /> Applied on the router · checked in {Math.max(0, Math.round((now - lastCheckInMs) / 1000))}s ago
                </>
              )}
              {live === "offline" && (
                <>
                  <WifiOff size={13} style={{ color: "#dc2626" }} /> Saved. The router is not in contact right now; it applies this as soon as it reconnects.
                </>
              )}
            </p>
          )}
          {!live && (
            <p className="mt-1 flex items-center gap-1.5 text-xs text-muted">
              <StatusLight online={routerInContact} /> {routerInContact ? "Router in contact: changes apply within about 10 seconds." : "Router not in contact: changes apply when it reconnects."}
            </p>
          )}
          <p className="mt-1 text-sm text-muted">Only this router is affected: your other routers keep their internet. Pause the whole router, the hotspot bridge, the LAN bridge, or single ports. The router stays on and reachable.</p>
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
              <span key={p} className="inline-flex items-center gap-2 rounded-full border border-[#fca5a5] bg-surface px-3 py-1 text-xs font-semibold text-[#b91c1c]">
                {p}
                <button type="button" onClick={() => resume(p)} className="font-bold text-[#15803d] hover:underline">
                  Resume
                </button>
              </span>
            ))}
          </div>
        </div>
      )}

      <p className="mt-4 text-xs text-faint">
        Whole router also refuses new logins. Hotspot bridge holds customers&apos; traffic but keeps them signed in. LAN bridge and ports keep their addresses and can still
        reach the router. The internet port ({router.wanInterface || "ether1"}) is not listed.
      </p>
    </div>
  );
}
