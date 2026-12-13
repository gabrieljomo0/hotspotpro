"use client";

// The name customers see at the start of every SMS (voucher codes, notices, offers) and on WhatsApp messages.
// One name for the business; a site or a single router can have its own. A router's name wins over its site's.

import { useEffect, useState } from "react";
import { BadgeCheck, Plus, X } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import { InfoTip } from "../shared/InfoTip";

type Names = { business: string; sites: Record<string, string>; routers: Record<string, string> };
const EMPTY: Names = { business: "", sites: {}, routers: {} };

export function SenderNamesCard() {
  const { routers, businessLocations, branding, showToast } = useDashboard();
  const [saved, setSaved] = useState<Names>(EMPTY);
  const [form, setForm] = useState<Names>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [addKey, setAddKey] = useState("");

  useEffect(() => {
    let stop = false;
    fetch("/api/state/senderNames", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((doc: { value?: Partial<Names> } | null) => {
        if (stop || !doc?.value) return;
        const v = { business: doc.value.business ?? "", sites: doc.value.sites ?? {}, routers: doc.value.routers ?? {} };
        setSaved(v);
        setForm(v);
      })
      .catch(() => undefined);
    return () => {
      stop = true;
    };
  }, []);

  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  const fallback = branding.businessName || "Your WiFi";
  const rows = [
    ...Object.keys(form.sites).map((id) => ({ key: `site:${id}`, kind: "Site", label: businessLocations.find((s) => s.id === id)?.name ?? "Removed site" })),
    ...Object.keys(form.routers).map((ip) => ({ key: `router:${ip}`, kind: "Router", label: routers.find((r) => r.ip === ip)?.name ?? ip })),
  ];
  const options = [
    ...businessLocations.filter((s) => !(s.id in form.sites)).map((s) => ({ key: `site:${s.id}`, label: `Site · ${s.name}` })),
    ...routers.filter((r) => !(r.ip in form.routers)).map((r) => ({ key: `router:${r.ip}`, label: `Router · ${r.name}` })),
  ];

  function valueOf(key: string) {
    const [kind, id] = [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)];
    return kind === "site" ? form.sites[id] ?? "" : form.routers[id] ?? "";
  }
  function setValue(key: string, value: string | null) {
    const [kind, id] = [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)];
    setForm((f) => {
      const group = { ...(kind === "site" ? f.sites : f.routers) };
      if (value === null) delete group[id];
      else group[id] = value.slice(0, 40);
      return kind === "site" ? { ...f, sites: group } : { ...f, routers: group };
    });
  }

  async function save() {
    setBusy(true);
    const trimmed = (m: Record<string, string>) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));
    const value = { business: form.business.trim(), sites: trimmed(form.sites), routers: trimmed(form.routers) };
    const r = await fetch("/api/state/senderNames", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ value }) }).catch(() => null);
    setBusy(false);
    if (!r?.ok) return showToast("Could not save the names.");
    setSaved(value);
    setForm(value);
    showToast("Saved. New texts use these names.");
  }

  const input = "h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm";

  return (
    <section className="mb-6 rounded-2xl border border-line bg-surface p-6" data-testid="sender-names">
      <h3 className="flex items-center gap-2 text-lg font-bold text-ink">
        <BadgeCheck size={18} /> Name customers see
        <InfoTip label="About the name customers see">
          Every text to a customer starts with this name, e.g. &quot;{form.business || fallback}: Your 1 GB voucher: 4821-7730&quot;. Used for voucher codes,
          notices and offers, by SMS and on WhatsApp. Give a site or a single router its own name if it trades under a different name.
        </InfoTip>
      </h3>

      <label className="mt-4 block max-w-md">
        <span className="text-sm font-semibold text-ink">Business name on messages</span>
        <input data-testid="sender-business" value={form.business} maxLength={40} placeholder={fallback} onChange={(e) => setForm({ ...form, business: e.target.value })} className={`mt-1.5 ${input}`} />
      </label>

      {rows.length > 0 && (
        <div className="mt-4 space-y-2">
          {rows.map((row) => (
            <div key={row.key} className="grid items-center gap-2 sm:grid-cols-[minmax(0,14rem)_1fr_auto]">
              <span className="truncate text-sm text-ink-2">
                <span className="text-xs text-muted">{row.kind} · </span>
                {row.label}
              </span>
              <input value={valueOf(row.key)} maxLength={40} placeholder={form.business || fallback} onChange={(e) => setValue(row.key, e.target.value)} className={input} />
              <button type="button" aria-label={`Remove ${row.label}`} onClick={() => setValue(row.key, null)} className="rounded-lg p-2 text-muted hover:bg-soft hover:text-ink">
                <X size={16} />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {options.length > 0 && (
          <>
            <select value={addKey} onChange={(e) => setAddKey(e.target.value)} className="h-10 rounded-lg border border-line-strong bg-surface px-2 text-sm" aria-label="Site or router">
              <option value="">Another name for a site or router…</option>
              {options.map((o) => (
                <option key={o.key} value={o.key}>
                  {o.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              data-testid="sender-add"
              disabled={!addKey}
              onClick={() => {
                setValue(addKey, "");
                setAddKey("");
              }}
              className="inline-flex h-10 items-center gap-1 rounded-lg border border-line-strong px-3 text-sm font-semibold text-ink disabled:opacity-40"
            >
              <Plus size={15} /> Add
            </button>
          </>
        )}
        <span className="flex-1" />
        <button type="button" disabled={!dirty || busy} onClick={() => setForm(saved)} className="h-10 rounded-lg border border-line-strong px-4 text-sm font-semibold text-ink-2 disabled:opacity-40">
          Cancel
        </button>
        <button type="button" data-testid="sender-save" disabled={!dirty || busy} onClick={save} className="h-10 rounded-lg bg-primary px-4 text-sm font-bold text-on-primary disabled:opacity-40">
          {busy ? "Saving…" : "Save"}
        </button>
      </div>
    </section>
  );
}
