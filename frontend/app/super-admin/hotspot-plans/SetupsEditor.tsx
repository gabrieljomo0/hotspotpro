"use client";

// Super admin → Hotspot plans → Ready-made setups. The setups people pick on the Hotspot Plan page
// (Community standard · 1 / 2 / 3 / more than 3 access points by default). Each setup is a list of items
// (the basic items priced under Website, or anything in the Shop) and how many: once, per access point
// or per PoE switch. "More than…" setups let the customer choose the number of access points.

import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp, Plus, Trash2 } from "lucide-react";

import { Card, Loading, api, dangerButton, inputClass, primaryButton, quietButton, useApi } from "../ui";

type CatalogItem = { key: string; name: string; unit: string; price: number; category: string };
type Per = "job" | "ap" | "switch";
type Setup = { id?: string; name: string; description: string; aps: number; chooseAps?: boolean; lines: { key: string; qty: number; per: Per }[] };
type Data = { packages: Setup[]; isDefault: boolean; catalog: CatalogItem[]; prices: { apsPerSwitch: number } };

const cedis = (n: number) => `GH₵ ${n.toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const PER: Record<Per, string> = { job: "once", ap: "per access point", switch: "per PoE switch" };

function totalOf(s: Setup, catalog: CatalogItem[], apsPerSwitch: number) {
  const switches = Math.ceil(s.aps / Math.max(1, apsPerSwitch));
  return s.lines.reduce((sum, l) => {
    const item = catalog.find((c) => c.key === l.key);
    const qty = l.qty * (l.per === "ap" ? s.aps : l.per === "switch" ? switches : 1);
    return sum + (item ? item.price * qty : 0);
  }, 0);
}

export function SetupsEditor() {
  const { data, error, reload } = useApi<Data>("/api/super/plan-packages", 600000);
  const [setups, setSetups] = useState<Setup[] | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (data && setups === null) setSetups(data.packages); // eslint-disable-line react-hooks/set-state-in-effect
  }, [data, setups]);

  if (!data || !setups) return <Card title="Ready-made setups"><Loading error={error} /></Card>;
  const catalog = data.catalog;
  const change = (i: number, patch: Partial<Setup>) => setSetups((cur) => cur!.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const changeLine = (i: number, k: number, patch: Partial<Setup["lines"][number]>) =>
    change(i, { lines: setups[i]!.lines.map((l, j) => (j === k ? { ...l, ...patch } : l)) });

  async function save(reset = false) {
    if (reset && !window.confirm("Go back to the default Community standard setups? Your own setups are removed.")) return;
    setBusy(true);
    setMessage(null);
    try {
      const r = await api<{ packages: Setup[] }>("/api/super/plan-packages", { method: "POST", body: JSON.stringify(reset ? { reset: true } : { packages: setups }) });
      setSetups(r.packages);
      setMessage({ ok: true, text: reset ? "Back to the default setups." : "Saved. The Hotspot Plan page shows these setups now." });
      await reload();
    } catch (err) {
      setMessage({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card
      title="Ready-made setups"
      subtitle={data.isDefault ? "The default setups, from your Website prices. Change them or add your own." : "Your own setups."}
      action={
        <div className="flex flex-wrap gap-2">
          <button type="button" className={quietButton} onClick={() => { setSetups([...setups, { name: "New setup", description: "", aps: 1, lines: [{ key: "base:router", qty: 1, per: "job" }] }]); setOpen(setups.length); }}>
            <Plus size={14} className="inline" /> Add setup
          </button>
          {!data.isDefault && <button type="button" className={quietButton} disabled={busy} onClick={() => save(true)}>Use the defaults</button>}
          <button type="button" className={primaryButton} disabled={busy} onClick={() => save()} data-testid="setups-save">{busy ? "Saving…" : "Save setups"}</button>
        </div>
      }
    >
      {message && <p className={`mb-3 text-sm ${message.ok ? "text-ink" : "text-red-600"}`}>{message.text}</p>}
      <ul className="divide-y divide-line">
        {setups.map((s, i) => (
          <li key={s.id ?? `new-${i}`} className="py-3" data-testid="setup-row">
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => setOpen(open === i ? null : i)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                {open === i ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                <span className="min-w-0">
                  <span className="block truncate font-semibold text-ink">{s.name}</span>
                  <span className="block text-xs text-muted">
                    {s.chooseAps ? `${s.aps}+ access points, customer chooses` : `${s.aps} access point${s.aps === 1 ? "" : "s"}`} · {s.lines.length} item{s.lines.length === 1 ? "" : "s"}
                  </span>
                </span>
              </button>
              <span className="font-black">{s.chooseAps ? "From " : ""}{cedis(totalOf(s, catalog, data.prices.apsPerSwitch))}</span>
              <button type="button" aria-label={`Remove ${s.name}`} className={`${dangerButton} px-2 py-1.5`} onClick={() => setSetups(setups.filter((_, j) => j !== i))}><Trash2 size={14} /></button>
            </div>
            {open === i && (
              <div className="mt-3 grid gap-3 rounded-lg bg-soft/50 p-3">
                <div className="grid gap-3 md:grid-cols-[2fr_3fr_1fr]">
                  <label className="text-sm font-semibold">Name<input className={`${inputClass} mt-1`} value={s.name} maxLength={80} onChange={(e) => change(i, { name: e.target.value })} /></label>
                  <label className="text-sm font-semibold">Short description<input className={`${inputClass} mt-1`} value={s.description} maxLength={200} onChange={(e) => change(i, { description: e.target.value })} /></label>
                  <label className="text-sm font-semibold">{s.chooseAps ? "At least (APs)" : "Access points"}<input type="number" min={1} max={500} className={`${inputClass} mt-1`} value={s.aps} onChange={(e) => change(i, { aps: Math.max(1, Math.min(500, Number(e.target.value) || 1)) })} /></label>
                </div>
                <label className="flex items-center gap-2 text-sm font-semibold">
                  <input type="checkbox" checked={!!s.chooseAps} onChange={(e) => change(i, { chooseAps: e.target.checked || undefined })} /> The customer chooses how many access points
                </label>
                <table className="w-full text-sm">
                  <thead className="text-xs text-muted"><tr><th className="py-1 text-left font-semibold">Item</th><th className="py-1 text-left font-semibold">How many</th><th className="py-1 text-left font-semibold">Counted</th><th /></tr></thead>
                  <tbody>
                    {s.lines.map((l, k) => {
                      const item = catalog.find((c) => c.key === l.key);
                      return (
                        <tr key={k} className="border-t border-line">
                          <td className="py-1.5 pr-2">
                            <select className={inputClass} value={l.key} onChange={(e) => changeLine(i, k, { key: e.target.value })} aria-label="Item">
                              {!item && <option value={l.key}>(item no longer exists)</option>}
                              {catalog.map((c) => <option key={c.key} value={c.key}>{c.name} · {c.price > 0 ? `${cedis(c.price)} ${c.unit === "piece" ? "each" : `per ${c.unit}`}` : "no price yet"}</option>)}
                            </select>
                          </td>
                          <td className="w-28 py-1.5 pr-2"><input type="number" min={0} step="any" className={inputClass} value={l.qty} onChange={(e) => changeLine(i, k, { qty: Number(e.target.value) })} aria-label="How many" /></td>
                          <td className="w-44 py-1.5 pr-2">
                            <select className={inputClass} value={l.per} onChange={(e) => changeLine(i, k, { per: e.target.value as Per })} aria-label="Counted">
                              {(Object.keys(PER) as Per[]).map((p) => <option key={p} value={p}>{PER[p]}</option>)}
                            </select>
                          </td>
                          <td className="w-10 py-1.5"><button type="button" aria-label="Remove item" className="rounded-lg p-1.5 text-muted hover:bg-soft" onClick={() => change(i, { lines: s.lines.filter((_, j) => j !== k) })}><Trash2 size={14} /></button></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <button type="button" className={`${quietButton} w-fit`} onClick={() => change(i, { lines: [...s.lines, { key: catalog[0]?.key ?? "base:router", qty: 1, per: "job" }] })}>
                  <Plus size={14} className="inline" /> Add item
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted">Items with no price yet are left off the invoice. Shop items come from Super admin → Shop.</p>
    </Card>
  );
}
