"use client";

// Super admin → Hotspot plans. Every invoice (estimate) someone made on the public Hotspot Plan page:
// who, what kind of hotspot, how many people and the expected total. Call them back, download the list.

import { askConfirm } from "@/components/dashboard/shared/askConfirm";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { ArrowLeft, ChevronDown, ChevronUp, Download, Search, Trash2 } from "lucide-react";

import { Card, Loading, ago, api, downloadPdf, inputClass, quietButton, useApi, PageInfo } from "../ui";
import { dayText } from "@/lib/dates";
import { SetupsEditor } from "./SetupsEditor";
import { downloadEstimatePdf } from "@/lib/estimatePdf";
import { currencyLabel, platformMoney, usePlatformCurrency } from "@/lib/platformMoney";
import { BUSINESS_LOCATION } from "@/lib/siteContact";

type Line = { item: string; qty: number; unit: string; price: number; total: number };
type Estimate = {
  id: string; number: string; createdAt: string; validUntil: string; name: string; phone: string; email?: string; location?: string;
  typeName: string; users: number; lines: Line[]; total: number; region?: string; mode?: string; notPriced?: string[]; separate?: string[]; summary?: { aps: number; switches: number; cableMeters: number; links: number };
  choices?: {
    place?: string; internet?: string; starlink?: string; power?: string; buildings?: number; floors?: number;
    poles?: boolean; when?: string; budget?: number; notes?: string; landmark?: string; gps?: { lat: number; lng: number; accuracy?: number };
    linkType?: string; indoorInfo?: string; videos?: string[]; videoLink?: string;
  };
};
const WHEN: Record<string, string> = { now: "as soon as possible", month: "within a month", later: "later this year", checking: "just checking prices" };
const LINK: Record<string, string> = { p2p: "point-to-point", p2mp: "point-to-multipoint", sector: "120° sector", omni: "360° omni" };
function answers(c: NonNullable<Estimate["choices"]>, mode?: string) {
  if (mode === "package") return c.linkType ? `links: ${LINK[c.linkType] ?? c.linkType}` : "";
  return [
    c.place === "outdoor" ? "Outdoors" : c.place === "both" ? "Indoors and outdoors" : c.place ? "Indoors" : "",
    c.buildings ? `${c.buildings} building(s)${c.floors ? `, ${c.floors} floor(s)` : ""}` : "",
    mode === "custom" ? "" : c.internet === "want" ? `wants Starlink (${c.starlink === "auto" ? "chosen for them" : c.starlink})` : c.internet === "have" ? "has internet" : "",
    c.power === "cuts" ? "frequent power cuts" : "",
    c.poles ? "needs poles" : "",
    c.linkType ? `links: ${LINK[c.linkType] ?? c.linkType}` : "",
    c.when ? `wanted ${WHEN[c.when] ?? c.when}` : "",
    c.budget ? `budget ${platformMoney(c.budget, 0)}` : "",
  ].filter(Boolean).join(" · ");
}

const cedis = (n: number) => platformMoney(n);

/** `asked`: the one invoice to show, from the address (?invoice=…, the link on the Requests page). */
function HotspotPlans({ asked }: { asked: string | null }) {
  const currency = usePlatformCurrency();
  const { data, error, reload } = useApi<{ estimates: Estimate[] }>("/api/super/estimates", 30000);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(asked);

  /** A video someone sent: a link that works for an hour, opened in a new tab. */
  async function watch(path: string) {
    const tab = window.open("", "_blank");
    try {
      const r = await api<{ url: string }>(`/api/super/plan-video?path=${encodeURIComponent(path)}`);
      if (tab) tab.location.assign(r.url); else window.location.assign(r.url);
    } catch (err) {
      tab?.close();
      window.alert(err instanceof Error ? err.message : "That video can't be opened.");
    }
  }
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = data?.estimates ?? [];
    if (asked) return list.filter((e) => e.id === asked);
    return q ? list.filter((e) => `${e.number} ${e.name} ${e.phone} ${e.email ?? ""} ${e.location ?? ""} ${e.typeName}`.toLowerCase().includes(q)) : list;
  }, [data, query, asked]);

  function download() {
    const rows = [["Number", "Date", "Name", "Phone", "Email", "Area", "Kind", "People", `Total (${currencyLabel()})`],
      ...shown.map((e) => [e.number, dayText(e.createdAt), e.name, e.phone, e.email ?? "", e.location ?? "", e.typeName, e.users, e.total])];
    downloadPdf("Hotspot plan invoices", rows, "hotspot-plans");
  }

  async function remove(e: Estimate) {
    if (!(await askConfirm(`Delete invoice ${e.number} for ${e.name}?`, "Delete"))) return;
    try {
      await api("/api/super/estimates", { method: "POST", body: JSON.stringify({ action: "remove", id: e.id }) });
      setMessage({ ok: true, text: "Deleted." });
      await reload();
    } catch (err) {
      setMessage({ ok: false, text: (err as Error).message });
    }
  }

  return (
    <>
    <PageInfo>The ready-made setups and the invoices people made on the Hotspot Plan page (/hotspot-plan). Prices and kinds of hotspot are set under Website.</PageInfo>
    {asked ? <Link href="/super-admin/hotspot-plans" className={`${quietButton} mb-4 inline-flex items-center gap-1.5`} data-testid="all-invoices"><ArrowLeft size={14} /> All invoices</Link> : <SetupsEditor />}
    <Card title={asked ? "Invoice" : "Invoices"}>
      {!asked && <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input className={`${inputClass} pl-9`} placeholder="Search number, name, phone or area" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <button type="button" className={`${quietButton} inline-flex items-center gap-1.5`} disabled={shown.length === 0} onClick={download}><Download size={14} /> Download PDF ({shown.length})</button>
      </div>}
      {message && <p className={`mb-3 text-sm ${message.ok ? "text-ink" : "text-red-600"}`}>{message.text}</p>}
      {!data ? (
        <Loading error={error} />
      ) : shown.length === 0 ? (
        <p className="text-sm text-muted">{asked ? "This invoice is not here any more. It may have been deleted." : (data.estimates ?? []).length === 0 ? "Nobody has made a hotspot plan yet." : "No invoice matches that."}</p>
      ) : (
        <ul className="divide-y divide-line">
          {shown.map((e) => (
            <li key={e.id} className="py-3" data-testid="estimate-row">
              <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                <div>
                  <p className="font-semibold text-ink">{e.number} · {e.name}</p>
                  <p className="text-sm text-ink-2">{[e.phone, e.email, [e.location, e.region].filter(Boolean).join(", ")].filter(Boolean).join(" · ")}</p>
                  <p className="text-xs text-muted">{e.typeName}{e.users > 0 ? ` · ${e.users.toLocaleString(undefined)} users` : ""} · {ago(e.createdAt)}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-right text-lg font-black">{e.total > 0 ? cedis(e.total) : "To price"}{e.total > 0 && e.lines.some((l) => !(l.price > 0)) && <span className="block text-xs font-semibold text-muted">some items to price</span>}</span>
                  <button type="button" className={`${quietButton} inline-flex items-center gap-1`} onClick={() => setOpen(open === e.id ? null : e.id)}>
                    {open === e.id ? <ChevronUp size={14} /> : <ChevronDown size={14} />} Items
                  </button>
                  <button type="button" className={`${quietButton} inline-flex items-center gap-1`} data-testid="estimate-pdf" onClick={() => downloadEstimatePdf(e, { currency, address: BUSINESS_LOCATION })}><Download size={14} /> PDF</button>
                  <button type="button" className={quietButton} aria-label={`Delete ${e.number}`} onClick={() => remove(e)}><Trash2 size={14} /></button>
                </div>
              </div>
              {open === e.id && e.choices && (
                <div className="mt-3 rounded-lg bg-soft/60 px-3 py-2 text-sm">
                  {answers(e.choices, e.mode) && <p>{answers(e.choices, e.mode)}</p>}
                  {e.choices.gps && <p><a className="font-semibold underline" href={`https://www.google.com/maps?q=${e.choices.gps.lat},${e.choices.gps.lng}`} target="_blank" rel="noopener noreferrer" data-testid="estimate-map">Open the place on the map</a>{e.choices.gps.accuracy ? <span className="text-muted"> (within {e.choices.gps.accuracy} m)</span> : null}</p>}
                  {e.choices.landmark && <p className="text-muted">Landmark: {e.choices.landmark}</p>}
                  {e.choices.indoorInfo && <p className="whitespace-pre-line text-muted">The place: {e.choices.indoorInfo}</p>}
                  {e.choices.notes && <p className="whitespace-pre-line text-muted">Notes: {e.choices.notes}</p>}
                  {(!!e.choices.videos?.length || e.choices.videoLink) && (
                    <div className="mt-1 flex flex-wrap gap-2">
                      {e.choices.videos?.map((v, i) => (
                        <button key={v} type="button" className={quietButton} onClick={() => void watch(v)} data-testid="estimate-video">Watch video {i + 1}</button>
                      ))}
                      {e.choices.videoLink && <a href={e.choices.videoLink} target="_blank" rel="noopener noreferrer" className={quietButton}>Open video link</a>}
                    </div>
                  )}
                </div>
              )}
              {open === e.id && (
                <table className="mt-3 w-full max-w-2xl text-sm">
                  <tbody>
                    {e.lines.map((l) => (
                      <tr key={l.item} className="border-t border-line">
                        <td className="py-1.5">{l.item}</td>
                        <td className="py-1.5 text-right">{l.qty.toLocaleString(undefined)}{l.unit === "metre" ? " m" : ""}</td>
                        <td className="py-1.5 text-right">{l.price > 0 ? cedis(l.price) : ""}</td>
                        <td className="py-1.5 text-right font-semibold">{l.price > 0 ? cedis(l.total) : "On request"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {open === e.id && !!e.separate?.length && (
                <p className="mt-2 text-xs text-muted">Not included, agreed with the installer: {e.separate.join(", ").toLowerCase()}.</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
    </>
  );
}

/** Starts afresh when the invoice in the address changes. */
function HotspotPlansByAddress() {
  const asked = useSearchParams().get("invoice");
  return <HotspotPlans key={asked ?? "all"} asked={asked} />;
}

export default function HotspotPlansPage() {
  return (
    <Suspense fallback={<Loading error={null} />}>
      <HotspotPlansByAddress />
    </Suspense>
  );
}
