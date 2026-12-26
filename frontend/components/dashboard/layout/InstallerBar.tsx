"use client";

// Shown to an installer working inside a client's business:
//  - while setting it up: what is done so far, and "Hand over to client";
//  - during help access: whether they may only look or also make changes.
// Always with a way back to the installer portal.

import { askConfirm } from "@/components/dashboard/shared/askConfirm";
import { useEffect, useState } from "react";
import { CheckCircle2, Circle, Send, Wrench } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { purgeLocalCache } from "@/components/dashboard/context/localCache";

type View = { tenantId: string; name: string; mode: "view" | "edit"; setup: boolean };
type Me = { installer?: { id: string; name: string; home?: string }; installerView?: View | null };

export function InstallerBar() {
  const [me, setMe] = useState<Me | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [link, setLink] = useState("");
  const { routers, packages, businessLocations } = useDashboard();

  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => setMe(data))
      .catch(() => undefined);
  }, []);

  const view = me?.installerView;
  if (!me?.installer || !view) return null;
  // Back to the builder's own dashboard; after handing over, to their Client Sites list.
  const portal = me.installer.home ?? "/dashboards";
  const clientSites = portal === "/dashboards" ? "/dashboards/client-sites" : portal;

  async function exit() {
    try {
      await fetch("/api/installer/view", { method: "DELETE" });
    } catch {
      // go back regardless
    }
    purgeLocalCache();
    window.location.assign(portal);
  }

  async function handOver() {
    if (!view) return;
    if (!(await askConfirm(`Hand "${view.name}" over to its owner now?\n\nThey get a text with a link to choose their password. You keep access to work on it until they turn it off in Support access.`, "Hand it over", { calm: true }))) return;
    setBusy(true);
    setMessage("");
    try {
      const r = await fetch(`/api/installer/clients/${encodeURIComponent(view.tenantId)}/dispatch`, { method: "POST" });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        setMessage(data.message ?? "Could not hand it over.");
        return;
      }
      purgeLocalCache();
      if (data.link) {
        setLink(data.link);
        return;
      }
      window.location.assign(`${clientSites}?handed=${encodeURIComponent(view.name)}`);
    } finally {
      setBusy(false);
    }
  }

  if (link) {
    return (
      <div className="sticky top-0 z-[60] bg-primary px-4 py-3 text-sm text-on-primary" data-testid="installer-handover-link">
        <p className="font-bold">Handed over. The text message could not be sent, so give the owner this link to choose their password:</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <code className="break-all rounded bg-white/10 px-2 py-1 text-xs">{link}</code>
          <button type="button" onClick={() => navigator.clipboard?.writeText(link)} className="rounded-md bg-surface px-3 py-1 text-xs font-bold text-ink">
            Copy link
          </button>
          <button type="button" onClick={() => window.location.assign(portal)} className="rounded-md border border-white/40 px-3 py-1 text-xs font-bold">
            Back to my dashboard
          </button>
        </div>
      </div>
    );
  }

  const steps = [
    { label: "Site", done: businessLocations.length > 0 },
    { label: "Router", done: routers.length > 0 },
    { label: "Packages", done: packages.length > 0 },
  ];

  return (
    <div className="sticky top-0 z-[60] bg-primary px-4 py-2 text-sm text-on-primary" data-testid="installer-bar">
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
        <span className="flex items-center gap-2 font-semibold">
          <Wrench size={16} />
          {view.setup ? (
            <>Client site: setting up <strong>{view.name}</strong> for its owner</>
          ) : view.mode === "view" ? (
            <>Support access to <strong>{view.name}</strong>: view only, changes are not saved</>
          ) : (
            <>Support access to <strong>{view.name}</strong>: you can make changes</>
          )}
        </span>
        {view.setup && (
          <span className="flex items-center gap-3 text-xs" data-testid="installer-checklist">
            {steps.map((s) => (
              <span key={s.label} className={`flex items-center gap-1 ${s.done ? "text-white" : "text-white/60"}`}>
                {s.done ? <CheckCircle2 size={14} className="text-[#4ade80]" /> : <Circle size={14} />}
                {s.label}
              </span>
            ))}
          </span>
        )}
        <span className="flex items-center gap-2">
          {view.setup && (
            <button
              type="button"
              onClick={handOver}
              disabled={busy}
              className="flex items-center gap-1 rounded-md bg-surface px-3 py-1 text-xs font-bold text-ink hover:bg-soft disabled:opacity-60"
            >
              <Send size={13} /> {busy ? "Handing over…" : "Hand over to client"}
            </button>
          )}
          <button type="button" onClick={exit} className="rounded-md border border-white/40 px-3 py-1 text-xs font-bold hover:bg-white/10">
            Back to my dashboard
          </button>
        </span>
      </div>
      {message && <p className="mt-1 text-center text-xs font-semibold text-[#fca5a5]">{message}</p>}
    </div>
  );
}
