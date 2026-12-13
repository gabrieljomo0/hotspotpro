"use client";

// Customer contacts: every number from paid online purchases (the buyer's MoMo number, and the number
// they bought for), with purchases, spending and when they last bought. Offers by SMS go only to people
// who ticked "Send me offers" at checkout; the automatic "we miss you" text can run every day.

import { useEffect, useMemo, useState } from "react";
import { MessageCircle, MessageSquareText, RotateCw, Send, Users } from "lucide-react";

import { regionOf } from "@/lib/regions";

import { BackLink } from "@/components/dashboard/shared/BackLink";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { money } from "@/components/dashboard/shared/currency";

type Contact = {
  phone: string;
  roles: ("buyer" | "recipient")[];
  purchases: number;
  spent: number;
  firstAt: string;
  lastAt: string;
  lastPackage: string;
  optIn: boolean;
  lastOfferAt: string | null;
  routerIp?: string | null;
  routerName?: string;
  siteId?: string | null;
  siteName?: string;
  lastVoucher?: string;
};
type Winback = { enabled: boolean; days: number; message: string };

const FILTERS = [
  { id: "all", label: "Everyone", days: 0 },
  { id: "7", label: "No purchase in 7+ days", days: 7 },
  { id: "14", label: "14+ days", days: 14 },
  { id: "30", label: "30+ days", days: 30 },
] as const;

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

export default function CustomerContactsPage() {
  const { showToast } = useDashboard();
  const [contacts, setContacts] = useState<Contact[] | null>(null);
  const [winback, setWinback] = useState<Winback>({ enabled: false, days: 14, message: "" });
  const [savedWinback, setSavedWinback] = useState<Winback | null>(null);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const [onlyOptIn, setOnlyOptIn] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(0);
  const [place, setPlace] = useState("");
  const [kind, setKind] = useState<"notice" | "offer">("notice");
  const [dial, setDial] = useState("233");

  async function load() {
    const response = await fetch("/api/customers/contacts", { cache: "no-store" }).catch(() => null);
    if (!response?.ok) return setContacts([]);
    const data = (await response.json()) as { contacts: Contact[]; winback: Winback };
    setContacts(data.contacts);
    setWinback(data.winback);
    setSavedWinback(data.winback);
    setNow(Date.now());
  }
  useEffect(() => {
    fetch("/api/state/region", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((doc: { value?: { country?: string } } | null) => doc?.value?.country && setDial(regionOf(doc.value.country).dialCode))
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, []);

  const shown = useMemo(() => {
    const f = FILTERS.find((x) => x.id === filter)!;
    return (contacts ?? []).filter(
      (c) =>
        (!f.days || now - Date.parse(c.lastAt) > f.days * 86400000) &&
        (!onlyOptIn || c.optIn) &&
        (!place || (place.startsWith("site:") ? c.siteId === place.slice(5) : c.routerIp === place.slice(7))),
    );
  }, [contacts, filter, onlyOptIn, now, place]);

  // Sites and routers customers bought on, for the "Where" filter.
  const places = useMemo(() => {
    const sites = new Map<string, string>();
    const routers = new Map<string, string>();
    (contacts ?? []).forEach((c) => {
      if (c.siteId) sites.set(c.siteId, c.siteName || c.siteId);
      if (c.routerIp) routers.set(c.routerIp, c.routerName || c.routerIp);
    });
    return { sites: [...sites], routers: [...routers] };
  }, [contacts]);

  function waLink(phone: string, text: string) {
    const d = phone.replace(/[^0-9]/g, "");
    const intl = phone.trim().startsWith("+") ? d : d.startsWith("0") ? dial + d.slice(1) : d.length <= 9 ? dial + d : d;
    return `https://wa.me/${intl}?text=${encodeURIComponent(text)}`;
  }

  async function resend(phone: string) {
    const response = await fetch("/api/customers/offer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "voucher", phones: [phone] }) }).catch(() => null);
    const data = (await response?.json().catch(() => ({}))) as { message?: string } | undefined;
    showToast(data?.message ?? "Could not send.");
  }

  const pickedOptIn = (contacts ?? []).filter((c) => picked.includes(c.phone) && c.optIn).length;

  async function send() {
    if (message.trim().length < 5) return showToast("Write the message first.");
    setBusy(true);
    const response = await fetch("/api/customers/offer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, phones: picked, message }) }).catch(() => null);
    setBusy(false);
    const data = (await response?.json().catch(() => ({}))) as { sent?: number; skipped?: number; failed?: number; message?: string } | undefined;
    if (!response?.ok) return showToast(data?.message ?? "Could not send.");
    showToast(`Sent to ${data?.sent ?? 0}. ${kind === "offer" && data?.skipped ? `${data.skipped} skipped (did not agree to offers). ` : ""}${data?.failed ? `${data.failed} failed (check Settings → SMS).` : ""}`);
    setPicked([]);
    setMessage("");
    void load();
  }

  async function saveWinback() {
    const response = await fetch("/api/customers/offer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ winback }) }).catch(() => null);
    if (!response?.ok) return showToast("Could not save.");
    setSavedWinback(winback);
    showToast(winback.enabled ? `Automatic win-back on: after ${winback.days} days without buying.` : "Automatic win-back off.");
  }

  const winbackDirty = savedWinback && JSON.stringify(winback) !== JSON.stringify(savedWinback);

  return (
    <section className="w-full space-y-5">
      <BackLink />
      <div>
        <h2 className="flex items-center gap-2 text-3xl font-bold tracking-tight">
          <Users size={26} /> Customer contacts
        </h2>
        <p className="mt-1 max-w-3xl text-sm text-muted">
          Every number from online purchases: the Mobile Money number that paid, and the number a voucher was bought for, with the site and router
          they bought on. Send a notice (e.g. voucher running low, WiFi maintenance) to everyone on a site or router, or an offer to those who ticked{" "}
          <b>Send me offers</b> when buying. Texts start with the name set in Settings → SMS.
        </p>
      </div>

      <div className="rounded-2xl border border-line bg-surface p-5">
        <h3 className="flex items-center gap-2 text-base font-bold text-ink">
          <MessageSquareText size={17} /> Automatic &quot;we miss you&quot;
        </h3>
        <p className="mt-1 text-sm text-muted">Once a day, customers who agreed to offers and have not bought for the set days get this text (at most once in that time).</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-[auto_auto_1fr] sm:items-center">
          <label className="inline-flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" data-testid="winback-on" checked={winback.enabled} onChange={(e) => setWinback({ ...winback, enabled: e.target.checked })} className="h-4 w-4 accent-focus" />
            On
          </label>
          <label className="inline-flex items-center gap-2 text-sm">
            after
            <input type="number" min={3} max={180} value={winback.days} onChange={(e) => setWinback({ ...winback, days: Number(e.target.value) || 14 })} className="w-20 rounded-lg border border-line-strong px-2 py-1.5 text-sm" />
            days
          </label>
          <input value={winback.message} onChange={(e) => setWinback({ ...winback, message: e.target.value.slice(0, 300) })} className="w-full rounded-xl border border-line-strong px-3 py-2 text-sm" />
        </div>
        <div className="mt-3 flex justify-end gap-2">
          <button type="button" disabled={!winbackDirty} onClick={() => savedWinback && setWinback(savedWinback)} className="rounded-xl border border-line-strong px-4 py-2 text-sm font-semibold text-ink-2 disabled:opacity-40">
            Cancel
          </button>
          <button type="button" data-testid="winback-save" disabled={!winbackDirty} onClick={saveWinback} className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-on-primary disabled:opacity-40">
            Save
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-line bg-surface p-5">
        <div className="flex flex-wrap items-center gap-2">
          {FILTERS.map((f) => (
            <button key={f.id} type="button" onClick={() => setFilter(f.id)} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${filter === f.id ? "bg-primary text-on-primary" : "bg-soft text-ink-2"}`}>
              {f.label}
            </button>
          ))}
          {(places.sites.length > 0 || places.routers.length > 0) && (
            <select data-testid="contacts-place" value={place} onChange={(e) => setPlace(e.target.value)} className="ml-2 h-8 rounded-lg border border-line-strong bg-surface px-2 text-xs font-semibold" aria-label="Where they bought">
              <option value="">Every site and router</option>
              {places.sites.length > 0 && (
                <optgroup label="Whole site">
                  {places.sites.map(([id, name]) => (
                    <option key={id} value={`site:${id}`}>
                      {name}
                    </option>
                  ))}
                </optgroup>
              )}
              {places.routers.length > 0 && (
                <optgroup label="One router">
                  {places.routers.map(([ip, name]) => (
                    <option key={ip} value={`router:${ip}`}>
                      {name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          )}
          <label className="ml-2 inline-flex items-center gap-1.5 text-xs font-semibold text-ink-2">
            <input type="checkbox" checked={onlyOptIn} onChange={(e) => setOnlyOptIn(e.target.checked)} className="accent-focus" /> Only those who agreed to offers
          </label>
          <span className="ml-auto text-xs text-muted">{contacts === null ? "Loading…" : `${shown.length} of ${contacts.length}`}</span>
        </div>

        {contacts !== null && contacts.length === 0 && <p className="mt-6 text-center text-sm text-faint">No online purchases yet. Numbers appear here after customers buy on the WiFi login page.</p>}

        {shown.length > 0 && (
          <div className="mt-3 overflow-x-auto rounded-xl border border-line-soft">
            <table className="w-full text-left text-sm">
              <thead className="bg-soft-2 text-xs text-ink-2">
                <tr>
                  <th className="px-3 py-2">
                    <input
                      type="checkbox"
                      aria-label="Pick all shown"
                      checked={shown.every((c) => picked.includes(c.phone))}
                      onChange={(e) => setPicked(e.target.checked ? [...new Set([...picked, ...shown.map((c) => c.phone)])] : picked.filter((p) => !shown.some((c) => c.phone === p)))}
                    />
                  </th>
                  <th className="px-3 py-2 font-semibold">Number</th>
                  <th className="px-3 py-2 font-semibold">How</th>
                  <th className="px-3 py-2 font-semibold">Purchases</th>
                  <th className="px-3 py-2 font-semibold">Spent</th>
                  <th className="px-3 py-2 font-semibold">Last bought</th>
                  <th className="px-3 py-2 font-semibold">Where</th>
                  <th className="px-3 py-2 font-semibold">Offers</th>
                  <th className="px-3 py-2 font-semibold">Send</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((c) => (
                  <tr key={c.phone} data-testid="contact-row" className="border-t border-line-soft">
                    <td className="px-3 py-2">
                      <input type="checkbox" checked={picked.includes(c.phone)} onChange={() => setPicked((p) => (p.includes(c.phone) ? p.filter((x) => x !== c.phone) : [...p, c.phone]))} />
                    </td>
                    <td className="px-3 py-2 font-mono font-semibold">{c.phone}</td>
                    <td className="px-3 py-2 text-xs text-ink-2">{c.roles.map((r) => (r === "buyer" ? "Paid" : "Bought for")).join(" · ")}</td>
                    <td className="px-3 py-2">{c.purchases}</td>
                    <td className="px-3 py-2">{money(c.spent)}</td>
                    <td className="px-3 py-2 text-xs text-ink-2">
                      {day(c.lastAt)} · {c.lastPackage}
                    </td>
                    <td className="px-3 py-2 text-xs text-ink-2">
                      {c.routerName || "—"}
                      {c.siteName ? <span className="block text-muted">{c.siteName}</span> : null}
                    </td>
                    <td className="px-3 py-2 text-xs">{c.optIn ? <span className="font-semibold text-[#15803d]">Yes</span> : <span className="text-faint">No</span>}</td>
                    <td className="px-3 py-2">
                      <div className="flex gap-1">
                        {c.lastVoucher ? (
                          <button type="button" title="Text their last voucher code again" aria-label={`Send voucher again to ${c.phone}`} onClick={() => void resend(c.phone)} className="rounded-lg border border-line p-1.5 text-ink-2 hover:bg-soft">
                            <RotateCw size={14} />
                          </button>
                        ) : null}
                        <a
                          href={waLink(c.phone, c.lastVoucher ? `Your ${c.lastPackage} voucher: ${c.lastVoucher}` : "")}
                          target="_blank"
                          rel="noreferrer"
                          title="Open a WhatsApp chat with this number"
                          aria-label={`WhatsApp ${c.phone}`}
                          className="rounded-lg border border-line p-1.5 text-ink-2 hover:bg-soft"
                        >
                          <MessageCircle size={14} />
                        </a>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {picked.length > 0 && (
          <div className="mt-4 rounded-xl bg-soft-2 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-line bg-surface p-0.5" role="radiogroup" aria-label="Kind of message">
                {([
                  ["notice", "Notice"],
                  ["offer", "Offer"],
                ] as const).map(([k, label]) => (
                  <button key={k} type="button" role="radio" aria-checked={kind === k} data-testid={`msg-${k}`} onClick={() => setKind(k)} className={`rounded-md px-3 py-1 text-xs font-semibold ${kind === k ? "bg-primary text-on-primary" : "text-ink-2"}`}>
                    {label}
                  </button>
                ))}
              </div>
              <p className="text-sm font-semibold text-ink">
                {kind === "notice"
                  ? `To all ${picked.length} picked: about their WiFi (voucher running low, maintenance…)`
                  : `Offer to ${picked.length} picked (${pickedOptIn} agreed to offers; the others are skipped)`}
              </p>
            </div>
            <textarea value={message} onChange={(e) => setMessage(e.target.value.slice(0, 300))} rows={2} placeholder={kind === "notice" ? "e.g. Your voucher is running low. Buy a new one on the WiFi login page." : "e.g. Weekend bonus: 2 GB for 5 cedis. Buy on the WiFi login page!"} className="mt-2 w-full rounded-xl border border-line-strong px-3 py-2 text-sm" />
            <div className="mt-2 flex justify-end gap-2">
              <button type="button" onClick={() => setPicked([])} className="rounded-xl border border-line-strong px-4 py-2 text-sm font-semibold text-ink-2">
                Cancel
              </button>
              <button type="button" data-testid="offer-send" disabled={busy || (kind === "offer" && pickedOptIn === 0)} onClick={send} className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-on-primary disabled:opacity-40">
                <Send size={14} /> {busy ? "Sending…" : `Send to ${kind === "offer" ? pickedOptIn : picked.length}`}
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
