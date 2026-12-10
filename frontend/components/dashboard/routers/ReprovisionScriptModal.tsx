"use client";

// The WinBox paste script for Reprovision. ReprovisionScriptHost opens it when the router is not
// checking in (offline) — a router that is online is reprovisioned directly, without this modal.

import { useEffect, useMemo, useState } from "react";
import { Check, Copy } from "lucide-react";

import { ModalFrame } from "@/components/dashboard/agents/detail/ModalFrame";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import type { RouterInfo } from "@/components/dashboard/data/dashboard-data";
import { buildReprovisionCommand, cleanReprovisionSsid } from "./reprovisionCommand";
import { StatusLight } from "./StatusLight";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";

export type ReprovisionMode = "auto" | "paste";

export function ReprovisionScriptModal({
  router,
  offline = false,
  onClose,
}: {
  router: RouterInfo;
  /** Kept for older callers; the modal always shows the paste script. */
  mode?: ReprovisionMode;
  /** Opened because the router is not checking in — say so above the script. */
  offline?: boolean;
  onClose: () => void;
}) {
  const { getCaptivePortalConfigForSite, getEffectiveSsid, showToast } = useDashboard();
  const [origins, setOrigins] = useState<string[]>([]);
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState(false);

  const siteId = router.siteId ?? router.ip;
  const portal = getCaptivePortalConfigForSite(siteId);
  const ssid = cleanReprovisionSsid(portal.ssid || getEffectiveSsid(router.ip) || router.name || "HotspotPro") || "HotspotPro";
  const token = router.provisioningToken;
  const paste = true;

  useEffect(() => {
    if (!paste) return;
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
      } catch {
        /* none */
      }
      // Prefer Fly (HTTPS + UDP RADIUS). Render is HTTPS-only fallback.
      list.unshift("https://hotspotpro-api.fly.dev", "https://hotspotpro-api.onrender.com");
      if (typeof window !== "undefined" && !/^(localhost|127\.|\[::1\])/.test(window.location.hostname)) {
        list.push(window.location.origin);
      }
      const unique = [...new Set(list.filter(Boolean))];
      if (alive) {
        setOrigins(unique);
        setOrigin((current) => current || unique[0] || "https://hotspotpro-api.fly.dev");
      }
    })();
    return () => {
      alive = false;
    };
  }, [paste]);

  const command = useMemo(
    () =>
      token && origin
        ? buildReprovisionCommand({ origin, token, ssid, dnsName: router.dnsName, routerName: router.name })
        : "",
    [token, origin, ssid, router.dnsName, router.name],
  );

  async function copy() {
    if (!command) return;
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      showToast("Script copied. Paste it in WinBox → New Terminal, then press Enter.");
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      showToast("Select the script and copy it manually.");
    }
  }

  return (
    <ModalFrame
      title="Reprovision"
      subtitle={router.name}
      onClose={onClose}
      widthClass="max-w-2xl"
      testId="reprovision-script-modal"
    >
      {!token ? (
        <p className="text-sm text-ink-2">
          This router has no setup link yet. Remove it and add it again from Add Router.
        </p>
      ) : (
        <div className="space-y-4">
          {offline && (
            <p data-testid="reprovision-offline" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-900">
              <StatusLight online={false} />
              Router is offline
              <InfoTip label="Why paste a script?">
                This router is not checking in to HotspotPro right now, so it cannot be reprovisioned from here. Paste the script below in WinBox once.
              </InfoTip>
            </p>
          )}
          <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
            Paste this in WinBox → New Terminal
            <InfoTip label="What does this script do?">
              It refreshes the hotspot, captive portal and WiFi (SSID: <span className="font-mono font-semibold">{ssid}</span>). People already
              online stay connected, and vouchers and packages on the router are kept.
            </InfoTip>
          </p>

          {origins.length > 1 && (
            <div className="block text-xs font-semibold text-ink-2">
              <span className="flex items-center gap-1">
                Server address
                <InfoTip label="Which address?">Pick an address this router can reach. The first one is usually right.</InfoTip>
              </span>
              <select
                value={origin}
                onChange={(event) => setOrigin(event.target.value)}
                aria-label="Server address the router can reach"
                className="mt-1 h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
              >
                {origins.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>
          )}

          {!origin ? (
            <p className="text-sm text-ink">
              Open this site on a network address the router can reach (not localhost), or set{" "}
              <code>HOTSPOTPRO_PUBLIC_URL</code> and restart.
            </p>
          ) : (
            <>
              <code
                data-testid="reprovision-modal-command"
                className="block max-h-48 overflow-auto break-all rounded-xl bg-primary p-3 font-mono text-[11px] leading-relaxed text-on-primary"
              >
                {command}
              </code>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  data-testid="reprovision-modal-copy"
                  onClick={() => void copy()}
                  className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover"
                >
                  {copied ? <Check size={15} /> : <Copy size={15} />}
                  {copied ? "Copied" : "Copy script"}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-semibold text-ink hover:bg-soft"
                >
                  Close
                </button>
              </div>
            </>
          )}

          <p className="flex items-center gap-1.5 text-xs text-muted">
            Step by step
            <InfoTip label="How to paste the script">
              <span className="block">1. In WinBox open New Terminal.</span>
              <span className="block">2. If you see “new password&gt;”, press Ctrl+C once.</span>
              <span className="block">3. Paste the script and press Enter.</span>
              <span className="block">4. Wait until it prints that reconfiguration finished.</span>
            </InfoTip>
          </p>
        </div>
      )}
    </ModalFrame>
  );
}
