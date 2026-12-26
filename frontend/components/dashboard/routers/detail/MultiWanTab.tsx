"use client";

// Multi-WAN tab: load balancing / failover for ISP links.
// Remote WinBox is secondary — tunnel comes from the router setup script once.

import { confirmThen } from "@/components/dashboard/shared/askConfirm";
import { dateTimeText } from "@/lib/dates";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Trash2 } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { savedText, saveToRouter } from "@/components/dashboard/shared/backgroundSave";
import type { RouterInfo, RouterISPLink } from "@/components/dashboard/data/dashboard-data";
import {
  DEFAULT_WAN_MODE,
  defaultIspLink,
  ensureMinimumIspLinks,
} from "@/components/dashboard/routers/multiWanDefaults";
import { useAccess } from "@/components/dashboard/shared/useAccess";
import { DirtyApplyBar } from "@/components/dashboard/shared/DirtyApplyBar";

function seedIspLinks(router: RouterInfo): RouterISPLink[] {
  if ((router.ispLinks ?? []).length > 0) return router.ispLinks;
  const links = ensureMinimumIspLinks([]);
  const wan = (router.wanInterface || "ether1").trim() || "ether1";
  links[0] = { ...links[0], interface: wan, label: "Primary ISP", allowRemovalFromBridge: true };
  if (links[1]?.interface === wan) {
    const alt = wan === "ether1" ? "ether2" : "ether1";
    links[1] = { ...links[1], interface: alt, allowRemovalFromBridge: true };
  }
  return links;
}

const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/;
const PORT = /^(ether|sfp|sfp-sfpplus|sfpplus|lte|wlan|wifi|vlan|pppoe-out)[A-Za-z0-9._-]*$/;

/** What stops these lines from working on the router, in words, or "" when they are fine. */
function linkProblem(links: RouterISPLink[], managementPort: string): string {
  const seen = new Set<string>();
  for (const link of links) {
    const name = link.label.trim() || link.interface;
    const port = link.interface.trim();
    if (!PORT.test(port)) return `${name}: write the port as it is on the router, such as ether2.`;
    if (seen.has(port)) return `${port} is used by two lines. Each internet line needs its own port.`;
    seen.add(port);
    if (port === managementPort) return `${port} is the management port, so it cannot be an internet line.`;
    if (!IPV4.test(link.healthCheckIp.trim())) return `${name}: the health check IP must be an address such as 8.8.8.8.`;
    if (link.gateway.trim() && !IPV4.test(link.gateway.trim())) return `${name}: the gateway must be an address such as 192.168.1.1.`;
    if (link.connectionType !== "Static") continue;
    if (!link.gateway.trim()) return `${name}: a static line needs the gateway your internet provider gave you.`;
    const [ip, bits = "24"] = (link.address ?? "").trim().split("/");
    if (link.address?.trim() && !(IPV4.test(ip) && /^\d{1,2}$/.test(bits) && Number(bits) >= 1 && Number(bits) <= 32)) return `${name}: the router address must look like 41.10.0.2/24.`;
  }
  return "";
}

const LINE_TEXT = { up: "Working", cable: "Down: no cable", address: "Down: no address from the provider", dead: "Down: connected, but no internet" } as const;
/** The router repeats its report every 10 minutes, so an older one no longer counts. */
const LINE_FRESH_MS = 15 * 60_000;

/** Whether this line works right now, from the router's own test. */
function LineBadge({ router, link, saved, inUse }: { router: RouterInfo; link: RouterISPLink; saved: boolean; inUse: boolean }) {
  const line = (router.lineStates ?? []).find((l) => l.port === link.interface.trim());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const fresh = !!router.lineStatesAt && now - Date.parse(router.lineStatesAt) < LINE_FRESH_MS;
  const known = saved && inUse && router.status === "Online" && fresh ? line : undefined;
  const text = known
    ? LINE_TEXT[known.state]
    : !saved
      ? "Save to test this line"
      : !inUse
        ? "Not in use"
        : router.status !== "Online"
          ? "Not known while the router is offline"
          : "Waiting for the router's first test";
  const tone = !known ? "bg-soft text-ink-2" : known.state === "up" ? "bg-[#16a34a]/10 text-ink" : "bg-[#dc2626]/10 text-ink";
  return (
    <span data-testid="line-state" className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold ${tone}`}>
      <span className={`h-2 w-2 rounded-full ${!known ? "bg-line-strong" : known.state === "up" ? "bg-[#16a34a]" : "bg-[#dc2626]"}`} />
      {text}
      {known && <span className="font-normal">since {dateTimeText(known.since)}</span>}
    </span>
  );
}

export function MultiWanTab({ router }: { router: RouterInfo }) {
  const balancing = useAccess()?.extras?.balancing;
  const { updateMultiWanConfig, showToast, toggleRemoteAccess } = useDashboard();
  // Routers set up by the server may have no Multi-WAN fields at all yet.
  const currentLinks = router.ispLinks ?? [];
  const currentMode: RouterInfo["multiWanMode"] = router.multiWanMode ?? "Single WAN";
  const needsDefaults = currentLinks.length === 0;
  const [wanMode, setWanMode] = useState<RouterInfo["multiWanMode"]>(
    needsDefaults && currentMode === "Single WAN" ? DEFAULT_WAN_MODE : currentMode,
  );
  const [ispLinks, setIspLinks] = useState<RouterISPLink[]>(() => seedIspLinks(router));
  const [filledIn] = useState(needsDefaults);
  // Suggested defaults are only a starting point: nothing reaches the router until Submit.
  const [savedMode, setSavedMode] = useState<RouterInfo["multiWanMode"]>(needsDefaults ? currentMode : wanMode);
  const [savedLinks, setSavedLinks] = useState<RouterISPLink[]>(needsDefaults ? currentLinks : ispLinks);
  const [appliedNote, setAppliedNote] = useState<string | null>(
    router.multiWanAppliedAt ? `Last applied ${dateTimeText(router.multiWanAppliedAt)}` : null,
  );
  const dirty = useMemo(
    () => wanMode !== savedMode || JSON.stringify(ispLinks) !== JSON.stringify(savedLinks),
    [wanMode, savedMode, ispLinks, savedLinks],
  );
  const remoteOn = router.remoteAccessEnabled !== false && router.remoteAccessHold !== true;

  useEffect(() => {
    if ((router.ispLinks ?? []).length > 0 && !needsDefaults) {
      setWanMode(router.multiWanMode);
      setIspLinks(router.ispLinks);
      setSavedMode(router.multiWanMode);
      setSavedLinks(router.ispLinks);
    }
  }, [router.ip, router.multiWanMode, router.ispLinks, needsDefaults]);

  function addIspLink() {
    if (ispLinks.length === 1 && wanMode === "Single WAN") setWanMode(DEFAULT_WAN_MODE);
    setIspLinks((current) => [...current, defaultIspLink(current)]);
  }

  function updateIspLink(id: string, updates: Partial<RouterISPLink>) {
    setIspLinks((current) => current.map((link) => (link.id === id ? { ...link, ...updates } : link)));
  }

  function removeIspLink(id: string) {
    setIspLinks((current) => {
      if (current.length <= 1) return current;
      const next = current.filter((link) => link.id !== id);
      if (next.length === 1) setWanMode("Single WAN");
      return next;
    });
  }

  function saveMultiWan() {
    if (!dirty) return;
    const problem = linkProblem(ispLinks, router.managementPort ?? "");
    if (problem) return showToast(problem);
    // Shown as saved at once; the change is put back as unsaved if the server did not take it.
    setSavedMode(wanMode);
    setSavedLinks(ispLinks);
    void saveToRouter(router.ip, { action: "multiwan", multiWanMode: wanMode, ispLinks }).then((r) => {
      if (!r.ok) {
        setSavedMode(savedMode);
        setSavedLinks(savedLinks);
        showToast(r.status === 402 ? r.message : `Multi-WAN was NOT saved. ${r.message}`);
        return;
      }
      updateMultiWanConfig(router.ip, wanMode, ispLinks, true);
      setAppliedNote(`Saved ${new Date().toLocaleTimeString("en-GB")}`);
      showToast(savedText("Multi-WAN", router.name.split(" (")[0], r.live));
    });
  }

  return (
    <div className="space-y-5" data-testid="multiwan">
      <article className="rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
        <h3 className="text-base font-bold text-ink">Multi-WAN</h3>
        <p className="mt-1 text-sm text-muted">
          Load balancing and failover across your ISP links. Change mode or interfaces, then Save. The router picks it up in about 10 seconds.
        </p>
        {appliedNote && <p className="mt-2 text-xs font-semibold text-ink-2">{appliedNote}</p>}
      </article>

      {(balancing === "buy" || balancing === "free") && (
        <p data-testid="multiwan-extra" className="rounded-xl bg-soft p-3 text-sm text-ink-2">
          {balancing === "buy"
            ? "Using more than one internet line is a one-time extra. "
            : "Using more than one internet line is free for now. Once your free time ends it is a one-time extra, added to your bill if you still use it. "}
          <Link href="/dashboards/payments" className="font-semibold text-ink underline">See the price</Link>
        </p>
      )}

      {filledIn && (
        <p data-testid="multiwan-defaults-note" className="rounded-xl bg-soft p-3 text-xs text-ink-2">
          Two ISP links were filled in (DHCP, public DNS, health checks) and sent to the router. Match the interface names to your cables if needed, then Save again.
        </p>
      )}

      <article className="rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
        <label className="block">
          <span className="mb-2 block text-sm font-semibold text-ink-2">
            Mode <span className="text-red-500">*</span>
          </span>
          <select
            value={wanMode}
            disabled={ispLinks.length <= 1}
            onChange={(event) => setWanMode(event.target.value as typeof wanMode)}
            className="h-11 w-full rounded-xl border-2 border-line-strong bg-surface px-3 text-sm outline-none focus:border-focus"
          >
            <option value="Single WAN">Single WAN - use one internet link</option>
            <option value="Load Balancing">Load Balancing - share traffic equally</option>
            <option value="Failover">Failover - keep backup when one fails</option>
            <option value="Load Balancing + Failover">Load Balancing + Failover - share traffic equally, keep backup when one fails</option>
          </select>
        </label>
      </article>

      <p className="text-sm font-bold text-ink">ISP Links ({ispLinks.length})</p>
      {ispLinks.length === 1 && (
        <p data-testid="single-isp-note" className="rounded-xl bg-soft p-3 text-xs text-ink-2">
          Only one internet link is left, so this router runs as Single WAN. Add another link to turn load balancing back on.
        </p>
      )}
      {ispLinks.map((link, index) => (
        <article key={link.id} data-testid="isp-link" className="rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
          <div className="mb-3 flex items-center justify-between gap-3">
            <LineBadge
              router={router}
              link={link}
              saved={savedLinks.some((l) => l.id === link.id && l.interface === link.interface)}
              inUse={index === 0 || savedMode !== "Single WAN"}
            />
            <button
              type="button"
              data-testid="isp-remove"
              disabled={ispLinks.length <= 1}
              title={ispLinks.length <= 1 ? "At least one internet link is required" : "Remove this link"}
              onClick={() => confirmThen(`Remove ${link.label || "this internet line"}? Once you save, this router stops using it.`, "Remove", () => removeIspLink(link.id))}
              className="rounded-lg p-1.5 text-red-500 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-30"
            >
              <Trash2 size={14} />
            </button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-ink-2">Label *</span>
              <input value={link.label} onChange={(e) => updateIspLink(link.id, { label: e.target.value })} className="h-11 w-full rounded-xl border border-line px-3 text-sm outline-none focus:border-focus" />
            </label>
            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-ink-2">Interface *</span>
              <input value={link.interface} onChange={(e) => updateIspLink(link.id, { interface: e.target.value })} placeholder="e.g. ether2" className="h-11 w-full rounded-xl border border-line px-3 text-sm outline-none focus:border-focus" />
            </label>
            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-ink-2">Connection type *</span>
              <select value={link.connectionType} onChange={(e) => updateIspLink(link.id, { connectionType: e.target.value as "DHCP" | "Static" })} className="h-11 w-full rounded-xl border border-line px-3 text-sm outline-none focus:border-focus">
                <option value="DHCP">DHCP</option>
                <option value="Static">Static</option>
              </select>
            </label>
            {link.connectionType === "Static" && (
              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-ink-2">Router address on this line</span>
                <input data-testid="isp-address" value={link.address ?? ""} onChange={(e) => updateIspLink(link.id, { address: e.target.value })} placeholder="e.g. 41.10.0.2/24 (blank if set in WinBox)" className="h-11 w-full rounded-xl border border-line px-3 text-sm outline-none focus:border-focus" />
              </label>
            )}
            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-ink-2">Gateway{link.connectionType === "Static" ? " *" : ""}</span>
              <input value={link.gateway} onChange={(e) => updateIspLink(link.id, { gateway: e.target.value })} placeholder={link.connectionType === "Static" ? "e.g. 41.10.0.1" : "Leave blank for DHCP"} className="h-11 w-full rounded-xl border border-line px-3 text-sm outline-none focus:border-focus" />
            </label>
            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-ink-2">DNS Servers</span>
              <input value={link.dnsServers} onChange={(e) => updateIspLink(link.id, { dnsServers: e.target.value })} placeholder="8.8.8.8,1.1.1.1" className="h-11 w-full rounded-xl border border-line px-3 text-sm outline-none focus:border-focus" />
            </label>
            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-ink-2">Health Check IP *</span>
              <input value={link.healthCheckIp} onChange={(e) => updateIspLink(link.id, { healthCheckIp: e.target.value })} className="h-11 w-full rounded-xl border border-line px-3 text-sm outline-none focus:border-focus" />
            </label>
          </div>
          <label className="mt-4 flex items-center gap-3">
            <button
              type="button"
              onClick={() => updateIspLink(link.id, { allowRemovalFromBridge: !link.allowRemovalFromBridge })}
              className={`relative h-6 w-11 shrink-0 rounded-full transition ${link.allowRemovalFromBridge ? "bg-primary" : "bg-line"}`}
            >
              <span className={`absolute left-0 top-0.5 h-5 w-5 rounded-full bg-surface shadow transition-transform ${link.allowRemovalFromBridge ? "translate-x-5" : "translate-x-0.5"}`} />
            </button>
            <span className="text-sm font-semibold text-ink-2">Remove from hotspot bridge (needed for ISP ports)</span>
          </label>
        </article>
      ))}

      <button type="button" onClick={addIspLink} className="inline-flex items-center gap-2 rounded-xl border border-dashed border-line-strong px-4 py-3 text-sm font-semibold text-ink hover:bg-surface">
        <Plus size={15} /> Add to ISP Links
      </button>

      <DirtyApplyBar
        dirty={dirty}
        onApply={saveMultiWan}
        onCancel={() => {
          setWanMode(savedMode);
          setIspLinks(savedLinks);
        }}
        hint="Multi-WAN changes are ready. Save pushes load balancing / failover to the router; Cancel puts back what was there."
        testId="multiwan-apply"
      />

      <article
        data-testid="multiwan-remote-winbox"
        className="rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)]"
      >
        <h3 className="text-base font-bold text-ink">Remote access</h3>
        <p className="mt-1 text-sm text-muted">
          WireGuard / Back To Home is part of the router configuration script.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${remoteOn ? "bg-soft text-ink" : "bg-slate-200 text-slate-700"}`}>
            {remoteOn ? "Remote on" : "Remote off"}
          </span>
          {router.wireguardConfig && (
            <span className="text-xs font-semibold text-ink-2">Tunnel stored from setup</span>
          )}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="multiwan-winbox-toggle"
            onClick={() => toggleRemoteAccess(router.ip, !remoteOn)}
            className="rounded-xl border border-focus bg-surface px-4 py-2.5 text-sm font-bold text-ink hover:bg-soft"
          >
            {remoteOn ? "Turn remote off" : "Enable remote access"}
          </button>
        </div>
      </article>
    </div>
  );
}
