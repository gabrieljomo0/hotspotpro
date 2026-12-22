"use client";

// Super admin: try the "Powered by" line of one business's captive portal and see it at once, then
// apply it to all its portals (or give the choice back to the business). The preview changes as you type;
// nothing is saved until Apply.
import { useState } from "react";
import { Wifi, X } from "lucide-react";

import { Card, api, inputClass, primaryButton, quietButton } from "../../ui";

type Mode = "hotspotpro" | "own" | "none";
type Own = { where: string; show: boolean; name: string; businessName: string };

const describe = (show: boolean, name: string) => (show ? "“Powered by Great PJ Enterprise”" : name ? `“Powered by ${name}”` : "no line (Great PJ Enterprise pop-up while typing)");

export function PoweredByCard({
  tenantId,
  businessName,
  plan,
  override,
  own,
  busy,
  run,
}: {
  tenantId: string;
  businessName: string;
  plan: "Standard" | "Pro";
  override: { show: boolean; name: string } | null | undefined;
  own: Own[];
  busy: boolean;
  run: (label: string, action: () => Promise<unknown>, done?: string) => Promise<void>;
}) {
  const start: Mode = override ? (override.show ? "hotspotpro" : override.name ? "own" : "none") : own[0] && !own[0].show && plan === "Pro" ? (own[0].name ? "own" : "none") : "hotspotpro";
  const [mode, setMode] = useState<Mode>(start);
  const [name, setName] = useState(override?.name || own.find((o) => o.name)?.name || "");
  const title = own.find((o) => o.businessName)?.businessName || businessName;
  const shownName = name.trim();

  const save = (body: unknown, done: string) =>
    run("Could not change Powered by", () => api(`/api/super/tenants/${tenantId}`, { method: "PATCH", body: JSON.stringify({ poweredBy: body }) }), done);

  return (
    <Card title="“Powered by” on the captive portal" subtitle="Try a line and see how customers will see it. Nothing changes until you apply.">
      <div className="grid gap-6 p-5 lg:grid-cols-[1fr_300px]" data-testid="powered-by-card">
        <div className="space-y-4">
          <div className="space-y-2">
            {([
              ["hotspotpro", "Powered by Great PJ Enterprise", "The standard line at the bottom."],
              ["own", "Their own brand", "e.g. “Powered by Newtech Network”."],
              ["none", "No line", "Customers see a small Great PJ Enterprise pop-up while they type."],
            ] as const).map(([id, label, hint]) => (
              <label key={id} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 ${mode === id ? "border-primary bg-soft" : "border-line"}`}>
                <input type="radio" name="powered-mode" checked={mode === id} onChange={() => setMode(id)} className="mt-1 accent-focus" data-testid={`powered-mode-${id}`} />
                <span>
                  <span className="block text-sm font-semibold text-ink">{label}</span>
                  <span className="block text-xs text-muted">{hint}</span>
                </span>
              </label>
            ))}
          </div>
          {mode === "own" && (
            <div className="flex items-center gap-2">
              <span className="shrink-0 text-sm text-muted">Powered by</span>
              <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="e.g., Newtech Network" className={inputClass} data-testid="powered-name" />
            </div>
          )}

          <div className="rounded-xl bg-soft p-3 text-xs text-ink-2">
            <p>
              <span className="font-semibold text-ink">Now on their portals: </span>
              {override ? <>{describe(override.show, override.name)} <span className="text-muted">(set by you)</span></> : plan !== "Pro" ? "“Powered by Great PJ Enterprise” (Standard plan)" : own.length ? own.map((o) => `${o.where}: ${describe(o.show, o.name)}`).join(" · ") : "“Powered by Great PJ Enterprise”"}
            </p>
            {!override && plan === "Pro" && <p className="mt-1 text-muted">This business is on Pro, so it can change this itself in its portal designer.</p>}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy || (mode === "own" && !shownName)}
              data-testid="powered-apply"
              onClick={() => save({ show: mode === "hotspotpro", name: mode === "own" ? shownName : "" }, "Powered by line applied to all its portals.")}
              className={primaryButton}
            >
              Apply to this business
            </button>
            {override && (
              <button type="button" disabled={busy} data-testid="powered-clear" onClick={() => save(null, "The business's own setting is used again.")} className={quietButton}>
                Give the choice back to the business
              </button>
            )}
          </div>
        </div>

        {/* phone preview */}
        <div className="mx-auto w-[260px]" data-testid="powered-preview">
          <div className="relative overflow-hidden rounded-[28px] border-[6px] border-ink bg-surface shadow-[0_12px_32px_rgba(0,0,0,0.18)]">
            {mode === "none" && (
              <div className="absolute inset-x-2 top-2 z-10 flex items-center gap-2 rounded-xl border border-line bg-surface px-2.5 py-2 shadow-lg">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary"><Wifi size={12} strokeWidth={3} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[10px] font-black text-ink">Powered by Great PJ Enterprise</span>
                  <span className="block text-[9px] text-muted">This WiFi login page runs on Great PJ Enterprise.</span>
                </span>
                <X size={11} className="text-muted" />
              </div>
            )}
            <div className="bg-primary px-4 pb-4 pt-6 text-center text-on-primary">
              <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-white/20 text-sm font-black">{title.slice(0, 2).toUpperCase()}</span>
              <p className="mt-2 truncate text-sm font-black">{title}</p>
              <p className="text-[10px] opacity-80">Fast and reliable WiFi</p>
            </div>
            <div className="space-y-2 px-4 py-4">
              <p className="text-center text-xs font-bold text-ink">Welcome! Enter your voucher</p>
              <div className="h-8 rounded-lg border border-line bg-soft px-2 text-[10px] leading-8 text-faint">{mode === "none" ? "AB12CD|" : "Voucher code"}</div>
              <div className="h-8 rounded-lg bg-primary text-center text-[11px] font-bold leading-8 text-on-primary">Connect</div>
              <div className="h-7 rounded-lg border border-line text-center text-[10px] font-semibold leading-7 text-ink-2">Buy a package</div>
            </div>
            <div className="border-t border-line px-4 py-3 text-center text-[10px] text-muted" data-testid="powered-preview-line">
              <p>Support: 024 000 0000</p>
              {mode === "hotspotpro" && <p className="mt-1 opacity-80">Powered by Great PJ Enterprise</p>}
              {mode === "own" && <p className="mt-1 opacity-80">Powered by {shownName || "…"}</p>}
            </div>
          </div>
          <p className="mt-2 text-center text-[11px] text-faint">Preview of the customer&apos;s phone</p>
        </div>
      </div>
    </Card>
  );
}
