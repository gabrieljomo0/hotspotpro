"use client";

// On a router's Captive Portal tab: copy this router's saved login page design to other routers, once.
// Nothing stays linked; each router keeps its own settings and can be changed on its own afterwards.

import { useState } from "react";
import { Copy } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import type { RouterInfo } from "../data/dashboard-data";
import { InfoTip } from "../shared/InfoTip";

export function CopyDesignCard({ router, dirty }: { router: RouterInfo; dirty: boolean }) {
  const { routers, businessLocations, copyCaptivePortalDesign } = useDashboard();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const fromKey = router.siteId || router.ip;
  // Routers in the same site already share this design.
  const others = routers.filter((r) => (r.siteId || r.ip) !== fromKey);
  if (others.length === 0) return null;
  const siteName = (r: RouterInfo) => businessLocations.find((s) => s.id === r.siteId)?.name;
  const toggle = (ip: string) => setPicked((p) => (p.includes(ip) ? p.filter((x) => x !== ip) : [...p, ip]));

  function copy() {
    const keys = others.filter((r) => picked.includes(r.ip)).map((r) => r.siteId || r.ip);
    copyCaptivePortalDesign(fromKey, keys);
    setPicked([]);
    setOpen(false);
  }

  return (
    <article className="rounded-2xl border border-line bg-surface p-4" data-testid="copy-design">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-sm font-semibold text-ink">
          <Copy size={16} className="text-muted" />
          Use this design on other routers
          <InfoTip label="About copying the design">
            Copies this router&apos;s saved login page (template, colours, text, login method, free trial and ads) to the
            routers you pick. It is a one-time copy: nothing stays linked, and each router can still be changed on its own.
            Wi-Fi names and passwords are not copied.
          </InfoTip>
        </p>
        <button
          type="button"
          data-testid="copy-design-open"
          onClick={() => setOpen(!open)}
          disabled={dirty}
          title={dirty ? "Save or cancel your changes first" : ""}
          className="rounded-lg border border-line px-3 py-1.5 text-xs font-bold text-ink-2 hover:bg-soft disabled:opacity-50"
        >
          {open ? "Close" : "Choose routers"}
        </button>
      </div>
      {open && (
        <div className="mt-3 border-t border-line-soft pt-3">
          <div className="mb-2 flex items-center justify-between text-xs text-muted">
            <span>Pick the routers that should get this design.</span>
            <button
              type="button"
              className="font-semibold text-ink-2 hover:underline"
              onClick={() => setPicked(picked.length === others.length ? [] : others.map((r) => r.ip))}
            >
              {picked.length === others.length ? "Clear" : "Select all"}
            </button>
          </div>
          <div className="max-h-56 space-y-1 overflow-y-auto">
            {others.map((r) => (
              <label key={r.ip} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-soft">
                <input type="checkbox" checked={picked.includes(r.ip)} onChange={() => toggle(r.ip)} data-testid="copy-design-router" />
                <span className="font-semibold text-ink">{r.name.split(" (")[0]}</span>
                {siteName(r) && <span className="text-xs text-muted">{siteName(r)}</span>}
              </label>
            ))}
          </div>
          <div className="mt-3 flex justify-end">
            <button
              type="button"
              data-testid="copy-design-apply"
              disabled={picked.length === 0}
              onClick={copy}
              className="rounded-lg bg-primary px-4 py-2 text-xs font-bold text-on-primary hover:bg-primary-hover disabled:opacity-50"
            >
              Copy to {picked.length || ""} router{picked.length === 1 ? "" : "s"}
            </button>
          </div>
        </div>
      )}
    </article>
  );
}
