"use client";

// The red / green banner at the top of a router's page.
//   red   — "Router lost internet": it stopped contacting HotspotPro (its internet or power is gone)
//   red   — "Router disconnected": you cut its internet; shows whether the router is following
//   green — "Back online": reconnected, or it recovered after losing contact (stays 10 minutes)
// Nothing is shown while the router is simply connected and healthy.

import { useEffect, useState } from "react";
import { Check, Copy, PlugZap, TriangleAlert, X } from "lucide-react";

import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { StatusLight } from "../StatusLight";

import type { RouterInfo } from "@/components/dashboard/data/dashboard-data";
import { openReprovisionScript } from "@/components/dashboard/shared/editEvents";
import { ago, fmtDuration } from "./routerUsageMath";
import { connectionIndicator } from "../routerConnection";
import { useRouterControl } from "../useRouterControl";

const FLY_API = "https://hotspotpro-api.fly.dev";
const LEGACY_FLY_API = "https://hotspotpro-api.onrender.com";

export function RouterConnectionBanner({ router, onReconnect }: { router: RouterInfo; onReconnect: () => void }) {
  const { control } = useRouterControl(router.ip, 5000);
  const info = control[router.ip];
  const [tick, setTick] = useState(() => Date.now());
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [origins, setOrigins] = useState<string[]>([]);
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Addresses a router on this network could use to reach this server (never "localhost").
  useEffect(() => {
    let alive = true;
    (async () => {
      const list: string[] = [];
      try {
        const response = await fetch("/api/provision/address", { cache: "no-store", credentials: "same-origin" });
        if (response.ok) {
          const json = (await response.json()) as { configured: string | null; candidates: { origin: string }[] };
          if (json.configured) list.push(json.configured.replace(/\/+$/, ""));
          for (const c of json.candidates) list.push(c.origin);
        }
      } catch { /* none */ }
      list.unshift(FLY_API, LEGACY_FLY_API);
      if (!/^(localhost|127\.|\[::1\])/.test(window.location.hostname)) list.push(window.location.origin);
      const unique = [...new Set(list.filter(Boolean))];
      if (alive) { setOrigins(unique); setOrigin((current) => current || unique[0] || FLY_API); }
    })();
    return () => { alive = false; };
  }, []);

  const indicator = connectionIndicator(router, info, tick);
  if (!indicator) return null;
  const key = `${indicator.kind}:${indicator.since ?? ""}`;
  if (indicator.kind === "back" && dismissed === key) return null;

  const since = indicator.since ? ago(tick - Date.parse(indicator.since)) : null;
  const command =
    info?.setupPath && origin
      ? `/tool fetch url="${origin}${info.setupPath}" dst-path=hotspotpro-internet-switch.rsc; :delay 2s; :do { :execute script={/import file-name=hotspotpro-internet-switch.rsc} file=hotspotpro-import-out.txt } on-error={ /import file-name=hotspotpro-internet-switch.rsc }; :do { /file remove [find where name=hotspotpro-import-out.txt] } on-error={ }`
      : "";

  async function copy() {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch { /* the text is selectable anyway */ }
  }

  const strip = "mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border px-4 py-2.5 text-sm";
  const smallBtn = "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold";

  if (indicator.kind === "back") {
    return (
      <div data-testid="router-banner" data-kind="back" className={`${strip} border-emerald-200 bg-emerald-50 text-emerald-900`}>
        <StatusLight online />
        <p className="font-semibold">Back online {since}</p>
        <InfoTip label="About this">
          {router.name} {indicator.how === "reconnected" ? "was reconnected" : "recovered and is talking to HotspotPro again"}
          {indicator.wasDownMs !== null && indicator.wasDownMs > 0 ? `. It was down for ${fmtDuration(indicator.wasDownMs / 1000)}` : ""}.
          {indicator.how === "reconnected" ? " Internet is restored; customers can log in again." : ""} This note goes away after 10 minutes.
        </InfoTip>
        <button type="button" aria-label="Dismiss" onClick={() => setDismissed(key)} className="ml-auto rounded-lg p-1 hover:bg-emerald-100"><X size={15} /></button>
      </div>
    );
  }

  const lost = indicator.kind === "lost";
  return (
    <div data-testid="router-banner" data-kind={indicator.kind} className={`${strip} flex-col items-stretch border-red-200 bg-red-50 text-red-900`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <StatusLight online={false} />
        <p className="font-semibold">
          {lost ? "Offline" : "Disconnected: internet is cut"}
          <span className="ml-1.5 font-normal text-red-800/80">
            {lost ? (since ? ` · last contact ${since}` : "") : ` · since ${since ?? "just now"}`}
            {lost && indicator.since ? ` (${fmtDuration((tick - Date.parse(indicator.since)) / 1000)})` : ""}
          </span>
        </p>
        <InfoTip label="Why is this router offline?">
          {lost ? (
            <>
              {router.name} has not contacted HotspotPro {since ? `since ${since}` : "for a while"}. It may have lost its internet or power, so customers on it
              are offline. If the router does have internet, it is not checking in to <span className="font-mono">{FLY_API}</span>: use{" "}
              <b>Paste reconnect script</b> in WinBox once (or Reprovision → paste script). Status and CPU stay blank until it checks in.
              {router.disconnected ? " It is also disconnected by you." : ""}
            </>
          ) : (
            <>Nobody can get online through {router.name} and new logins are refused until you reconnect it.</>
          )}
        </InfoTip>
        <div className="ml-auto flex flex-wrap gap-2">
          {lost && (
            <button type="button" data-testid="router-banner-paste" onClick={() => openReprovisionScript(router.ip, "paste")} className={`${smallBtn} border border-red-200 bg-surface text-red-900 hover:bg-red-100`}>
              <Copy size={13} /> Paste reconnect script
            </button>
          )}
          {router.disconnected && (
            <button type="button" data-testid="router-banner-reconnect" onClick={onReconnect} className={`${smallBtn} bg-primary text-on-primary hover:bg-primary-hover`}>
              <PlugZap size={13} /> Reconnect
            </button>
          )}
        </div>
      </div>

      {!lost && info && (
        <div className="text-xs" data-testid="router-banner-enforcement">
          {info.enforced ? (
            <p className="flex items-center gap-1.5">
              <Check size={13} /> The router is following this (last asked {ago(tick - Date.parse(info.lastCheckInAt ?? new Date(tick).toISOString()))}).
              <InfoTip label="About this">The router checks every 3 seconds whether it should stay disconnected.</InfoTip>
            </p>
          ) : (
            <div className="rounded-lg bg-surface p-3 text-ink">
              <p className="flex items-center gap-1.5 font-semibold">
                <TriangleAlert size={14} className="shrink-0 text-red-600" />
                {!info.hasToken ? "Only new logins are refused" : "The router hasn't picked this up yet"}
                <InfoTip label="What does this mean?">
                  {!info.hasToken
                    ? "This router has no setup link, so Disconnect can only refuse new logins; it cannot cut people already online. Remove it and add it again to get a setup link."
                    : "New logins are already refused. To cut everyone already online, run the command below on the router once: in WinBox open New Terminal, paste it and press Enter. The router must be able to reach the address."}
                </InfoTip>
              </p>
              {info.hasToken && (
                <div className="mt-2">
                  {origins.length > 1 && (
                    <select value={origin} onChange={(e) => setOrigin(e.target.value)} aria-label="Server address the router should use" className="mb-2 rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-xs">
                      {origins.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  )}
                  {command ? (
                    <div className="flex items-start gap-2">
                      <code data-testid="router-banner-command" className="block flex-1 break-all rounded-lg bg-soft p-2.5 text-[11px]">{command}</code>
                      <button type="button" onClick={() => void copy()} className={`${smallBtn} bg-primary text-on-primary hover:bg-primary-hover`}>
                        {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? "Copied" : "Copy"}
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs">
                      No address a router can reach was found (this page is open on localhost). Set <code>HOTSPOTPRO_PUBLIC_URL</code> and restart.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
