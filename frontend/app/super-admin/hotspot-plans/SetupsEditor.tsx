"use client";

// Super admin → Hotspot plans → Ready-made setups. The setups people pick on the Hotspot Plan page
// (home, Mini and Standard plans by default). Each setup is a list of items
// (the basic items priced under Website, or anything in the Shop) and how many: once, per access point
// or per PoE switch. "More than…" setups let the customer choose the number of access points.

import { askConfirm, confirmThen } from "@/components/dashboard/shared/askConfirm";
import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp, Eye, EyeOff, ImagePlus, Plus, Trash2, X } from "lucide-react";

import { Card, Loading, api, dangerButton, inputClass, primaryButton, quietButton, useApi } from "../ui";
import { platformMoney, usePlatformCurrency } from "@/lib/platformMoney";

type CatalogItem = { key: string; name: string; unit: string; price: number; category: string };
type Per = "job" | "ap" | "switch" | "link" | "run";
type Setup = {
  id?: string; name: string; description: string; aps: number; chooseAps?: boolean; lines: { key: string; qty: number; per: Per }[];
  tier?: string; placeTypeId?: string; users?: number | string; details?: string; photos?: string[]; videoUrl?: string; show?: boolean;
};
type Data = {
  packages: Setup[]; isDefault: boolean; catalog: CatalogItem[]; prices: { apsPerSwitch: number };
  tiers: string[]; types: { id: string; name: string }[];
};

/** Shrinks a picture to fit 1000 px and returns it as a JPEG data URL. */
async function shrink(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("That file is not a picture."));
      el.src = url;
    });
    for (const [max, q] of [[1000, 0.8], [800, 0.72], [640, 0.65]] as const) {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const out = canvas.toDataURL("image/jpeg", q);
      if (out.length <= 390_000) return out;
    }
    throw new Error("That photo is too big even after shrinking. Use a smaller picture.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

const cedis = (n: number) => platformMoney(n);
const PER: Record<Per, string> = { job: "once", ap: "per access point", link: "per link device (2+ access points)", run: "per cable run (each access point and link device)", switch: "per PoE switch (above 4 access points)" };

function totalOf(s: Setup, catalog: CatalogItem[], apsPerSwitch: number) {
  const links = s.aps >= 2 ? s.aps : 0;
  const n: Record<Per, number> = { job: 1, ap: s.aps, link: links, run: s.aps + links, switch: s.aps > 4 ? Math.ceil(s.aps / Math.max(1, apsPerSwitch)) : 0 };
  return s.lines.reduce((sum, l) => {
    const item = catalog.find((c) => c.key === l.key);
    const qty = l.qty * (n[l.per] ?? 1);
    return sum + (item ? item.price * qty : 0);
  }, 0);
}

export function SetupsEditor() {
  usePlatformCurrency(); // re-render once the platform currency is known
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
    if (reset && !(await askConfirm("Go back to the default plans? Your own setups are removed.", "Go back"))) return;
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
              {s.tier && <span className="rounded-full bg-tint px-2 py-0.5 text-xs font-bold text-ink">{s.tier}</span>}
              <span className="font-black">{s.chooseAps ? "From " : ""}{cedis(totalOf(s, catalog, data.prices.apsPerSwitch))}</span>
              <button
                type="button"
                onClick={() => change(i, { show: s.show === false })}
                className="inline-flex items-center gap-1 rounded-lg border border-line px-2 py-1.5 text-xs font-semibold"
                aria-label={s.show === false ? `Publish ${s.name}` : `Hide ${s.name}`}
                data-testid="setup-publish"
              >
                {s.show === false ? <><EyeOff size={13} /> Hidden</> : <><Eye size={13} /> Published</>}
              </button>
              <button type="button" aria-label={`Remove ${s.name}`} className={`${dangerButton} px-2 py-1.5`} onClick={() => confirmThen(`Remove the setup "${s.name}"? It is gone once you save.`, "Remove", () => setSetups(setups.filter((_, j) => j !== i)))}><Trash2 size={14} /></button>
            </div>
            {open === i && (
              <div className="mt-3 grid gap-3 rounded-lg bg-soft/50 p-3">
                <div className="grid gap-3 md:grid-cols-[2fr_3fr_1fr]">
                  <label className="text-sm font-semibold">Name<input className={`${inputClass} mt-1`} value={s.name} maxLength={80} onChange={(e) => change(i, { name: e.target.value })} /></label>
                  <label className="text-sm font-semibold">Short description<input className={`${inputClass} mt-1`} value={s.description} maxLength={200} onChange={(e) => change(i, { description: e.target.value })} /></label>
                  <label className="text-sm font-semibold">{s.chooseAps ? "At least (APs)" : "Access points"}<input type="number" min={1} max={500} className={`${inputClass} mt-1`} value={s.aps} onChange={(e) => change(i, { aps: Math.max(1, Math.min(500, Number(e.target.value) || 1)) })} /></label>
                </div>
                <div className="grid gap-3 md:grid-cols-3">
                  <label className="text-sm font-semibold">Plan level
                    <select className={`${inputClass} mt-1`} value={s.tier ?? ""} onChange={(e) => change(i, { tier: e.target.value || undefined })}>
                      <option value="">None</option>
                      {data.tiers.map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </label>
                  <label className="text-sm font-semibold">Kind of place
                    <select className={`${inputClass} mt-1`} value={s.placeTypeId ?? ""} onChange={(e) => change(i, { placeTypeId: e.target.value || undefined })}>
                      <option value="">Any</option>
                      {data.types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  </label>
                  <label className="text-sm font-semibold">Serves about (users)<input type="number" min={1} className={`${inputClass} mt-1`} value={s.users ?? ""} onChange={(e) => change(i, { users: e.target.value })} placeholder="optional" /></label>
                </div>
                <label className="text-sm font-semibold">Details: what is included and how it is set up
                  <textarea className={`${inputClass} mt-1 min-h-24`} value={s.details ?? ""} maxLength={3000} onChange={(e) => change(i, { details: e.target.value })} placeholder="e.g. Covers about 200 m around the compound. Outdoor access points on poles, one router in the office…" />
                </label>
                <div>
                  <p className="text-sm font-semibold">Photos (up to 4)</p>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {(s.photos ?? []).map((ph, k) => (
                      <span key={k} className="relative h-20 w-28 overflow-hidden rounded-lg border border-line bg-white">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={ph} alt="" className="h-full w-full object-cover" />
                        <button type="button" aria-label="Remove photo" onClick={() => change(i, { photos: (s.photos ?? []).filter((_, j) => j !== k) })} className="absolute right-1 top-1 rounded-full bg-black/60 p-0.5 text-white"><X size={12} /></button>
                      </span>
                    ))}
                    {(s.photos ?? []).length < 4 && (
                      <label className="flex h-20 w-28 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-line-strong text-xs font-semibold text-muted hover:bg-soft">
                        <ImagePlus size={18} /> Add photo
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          data-testid="setup-photo"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            e.target.value = "";
                            if (!f) return;
                            try { const url = await shrink(f); change(i, { photos: [...(setups[i]!.photos ?? []), url] }); } catch (err) { setMessage({ ok: false, text: (err as Error).message }); }
                          }}
                        />
                      </label>
                    )}
                  </div>
                </div>
                <label className="text-sm font-semibold">Video link (optional)
                  <input className={`${inputClass} mt-1`} value={s.videoUrl ?? ""} maxLength={300} onChange={(e) => change(i, { videoUrl: e.target.value })} placeholder="A YouTube link, or an https link to a video file" />
                </label>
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
      <p className="mt-3 text-xs text-muted">
        Published setups show on the Hotspot Plan page and the landing page. Items with no price yet are left off the invoice. The service charge, poles and transport are never on it: customers see a note to ask their installer. Shop items come from Super admin → Shop.
        Changes go live when you press Save setups.
      </p>
    </Card>
  );
}
