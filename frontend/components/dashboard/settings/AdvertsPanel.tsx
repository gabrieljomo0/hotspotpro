"use client";

// Settings → Adverts: the business's own adverts on its captive portal, on all routers or some,
// and whether HotspotPro may show its adverts there (no, until the owner says yes).

import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";

import { compressImage } from "@/components/portal/compressImage";
import { askConfirm } from "@/components/dashboard/shared/askConfirm";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { TowerLoading } from "@/components/TowerLoader";
import { Field, inputClass, Toggle } from "./SettingsFormControls";

type Ad = { id: string; text: string; image: string; on: boolean; until?: string; routers: string[] };
type Data = { ads: Ad[]; platform: boolean; mayAccept: boolean; max: number; routers: { ip: string; name: string }[] };
const card = "rounded-2xl border border-line bg-surface p-5 md:p-6";

export function AdvertsPanel() {
  const [data, setData] = useState<Data | null>(null);
  const [ads, setAds] = useState<Ad[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let live = true;
    fetch("/api/business/adverts", { cache: "no-store" })
      .then(async (r) => ({ ok: r.ok, d: await r.json().catch(() => ({})) }))
      .then(({ ok, d }) => {
        if (!live) return;
        if (!ok) return setNote({ ok: false, text: d.message ?? "Could not load the adverts." });
        setData(d);
        setAds(d.ads);
      })
      .catch(() => { if (live) setNote({ ok: false, text: "Could not reach the server." }); });
    return () => { live = false; };
  }, []);

  async function put(body: object, done: string) {
    setBusy(true);
    setNote(null);
    try {
      const r = await fetch("/api/business/adverts", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return setNote({ ok: false, text: d.message ?? "Could not save." });
      setData(d);
      if ("ads" in body) setAds(d.ads);
      setNote({ ok: true, text: done });
    } catch {
      setNote({ ok: false, text: "Could not reach the server." });
    } finally {
      setBusy(false);
    }
  }

  if (!data) return note ? <p className={`${card} text-sm text-muted`}>{note.text}</p> : <TowerLoading className="py-12" />;
  const change = (id: string, patch: Partial<Ad>) => { setNote(null); setAds((list) => list.map((a) => (a.id === id ? { ...a, ...patch } : a))); };
  const dirty = JSON.stringify(ads) !== JSON.stringify(data.ads);

  async function picture(id: string, file: File | undefined) {
    if (!file) return;
    const small = await compressImage(file, 900, 0.75);
    if (small) change(id, { image: small });
    else setNote({ ok: false, text: "That picture could not be read. Use a JPG or PNG." });
  }

  return (
    <div className="space-y-5">
      <div className={card} data-testid="own-adverts">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="flex items-center gap-1.5 text-lg font-bold">Your adverts <InfoTip>They show on your captive portal, above the login. With more than one they take turns. Up to {data.max}.</InfoTip></h3>
          {ads.length < data.max && (
            <button type="button" data-testid="ad-add" onClick={() => setAds((l) => [...l, { id: `new-${Date.now()}`, text: "", image: "", on: true, routers: [] }])} className="inline-flex h-10 items-center gap-2 rounded-xl border border-line px-4 text-sm font-bold hover:bg-soft"><Plus size={15} /> Add advert</button>
          )}
        </div>
        {ads.length === 0 && <p className="mt-4 rounded-xl bg-soft p-6 text-center text-sm text-muted">No adverts yet.</p>}
        {ads.map((a, i) => (
          <div key={a.id} className="mt-5 border-t border-line-soft pt-5" data-testid="ad">
            <div className="mb-4 flex items-center justify-between gap-3">
              <span className="text-sm font-bold">Advert {i + 1}</span>
              <span className="flex items-center gap-3">
                <Toggle checked={a.on} onChange={() => change(a.id, { on: !a.on })} label={`Show advert ${i + 1}`} />
                <button type="button" aria-label={`Delete advert ${i + 1}`} onClick={() => setAds((l) => l.filter((x) => x.id !== a.id))} className="flex h-9 w-9 items-center justify-center rounded-lg text-red-600 hover:bg-soft"><Trash2 size={16} /></button>
              </span>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Words"><input data-testid="ad-words" value={a.text} maxLength={160} onChange={(e) => change(a.id, { text: e.target.value })} placeholder="e.g. 10% off at Ama's Shop today" className={inputClass} /></Field>
              <Field label="Last day"><input type="date" value={a.until ?? ""} onChange={(e) => change(a.id, { until: e.target.value || undefined })} className={inputClass} /></Field>
              <div>
                <span className="mb-2 block text-sm font-semibold text-ink-2">Picture</span>
                {a.image ? (
                  <div className="flex items-center gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element -- their own picture */}
                    <img src={a.image} alt="" className="h-20 w-36 rounded-lg object-cover" />
                    <button type="button" onClick={() => change(a.id, { image: "" })} className="text-sm font-semibold text-red-600 hover:underline">Remove</button>
                  </div>
                ) : (
                  <input type="file" accept="image/*" aria-label="Advert picture" data-testid="ad-picture" onChange={(e) => void picture(a.id, e.target.files?.[0])} className="block w-full text-sm" />
                )}
              </div>
              {data.routers.length > 1 && (
                <fieldset>
                  <legend className="mb-2 text-sm font-semibold text-ink-2">Shows on</legend>
                  <div className="flex max-h-32 flex-wrap gap-x-5 gap-y-2 overflow-y-auto text-sm">
                    <label className="flex items-center gap-2"><input type="checkbox" checked={a.routers.length === 0} onChange={() => change(a.id, { routers: a.routers.length ? [] : [data.routers[0]!.ip] })} /> All routers</label>
                    {a.routers.length > 0 && data.routers.map((r) => (
                      <label key={r.ip} className="flex items-center gap-2">
                        <input type="checkbox" checked={a.routers.includes(r.ip)} onChange={(e) => change(a.id, { routers: e.target.checked ? [...a.routers, r.ip] : a.routers.filter((x) => x !== r.ip) })} /> {r.name.split(" (")[0]}
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
            </div>
          </div>
        ))}
        {(dirty || note) && (
          <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line-soft pt-5">
            {dirty && <button type="button" disabled={busy} onClick={() => void put({ ads }, "Saved.")} data-testid="ad-save" className="h-11 rounded-xl bg-primary px-6 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-60">{busy ? "Saving…" : "Save"}</button>}
            {note && <p role={note.ok ? "status" : "alert"} className={`text-sm font-semibold ${note.ok ? "text-[#15803d]" : "text-[#b91c1c]"}`}>{note.text}</p>}
          </div>
        )}
      </div>

      <div className={`${card} flex items-center justify-between gap-4`} data-testid="platform-adverts">
        <div>
          <h3 className="flex items-center gap-1.5 font-bold">HotspotPro adverts <InfoTip>Off until you switch it on. You can switch it off again at any time. Service notices and holiday greetings are not adverts.</InfoTip></h3>
          <p className="text-sm text-muted">{data.mayAccept ? "Let HotspotPro show its adverts on your captive portal." : `Only the owner can change this. It is ${data.platform ? "on" : "off"}.`}</p>
        </div>
        {data.mayAccept && (
          <Toggle
            checked={data.platform}
            label="HotspotPro adverts on my captive portal"
            onChange={async () => {
              if (busy) return;
              if (!data.platform && !(await askConfirm("Let HotspotPro show its adverts to your customers on your captive portal? You can switch it off at any time.", "Accept", { calm: true }))) return;
              await put({ platform: !data.platform }, data.platform ? "HotspotPro adverts are off." : "HotspotPro adverts are on.");
            }}
          />
        )}
      </div>
    </div>
  );
}
