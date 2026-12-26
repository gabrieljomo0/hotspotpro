"use client";

// Wish customers (premium): a holiday from the calendar, an offer, or the owner's own words. It can show on the
// business's own login page, and go by SMS to some or all of its own customers. Nothing goes out by itself unless
// a day is switched on below.

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { BellOff, Megaphone, MessageCircle, PencilLine, Search, Star } from "lucide-react";
import { Toggle } from "@/app/super-admin/Toggle";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { askConfirm } from "@/components/dashboard/shared/askConfirm";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { billingMoney } from "@/components/dashboard/shared/useBilling";
import { WishOnPortal, type PortalWish } from "./WishOnPortal";
import { dateTimeText, dayText } from "@/lib/dates";
import { smsParts } from "@/lib/smsParts";

type Day = { id: string; name: string; date: string; from: string; until: string; moon: boolean; sticker: string; effect?: string; title: string; message: string; sms: string; auto: boolean };
type Customer = { key: string; phone: string; packageName: string; lastAtMs: number; stopped: boolean };
type Send = { id: string; at: string; kind: "greeting" | "promo"; text: string; holiday?: string; auto?: boolean; total: number; sent: number; failed: number; detail?: string; done: boolean; keys?: string[] };
type Data = { premium: boolean; dialCode: string; price: number; currency: string; portal: PortalWish | null; smsReady: boolean; country: string; holidays: Day[]; customers: Customer[]; online: number; onlineOffers: number; sends: Send[] };

const CARD = "overflow-hidden rounded-2xl border border-line bg-surface";
const HEAD = "flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3";
const SHOWN = 300;
const chip = (on: boolean) => `inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm font-semibold ${on ? "border-focus bg-tint text-ink" : "border-line text-ink-2 hover:bg-soft"}`;

/** Opens the owner's own WhatsApp with the message written; nothing is sent until they press send there. */
const whatsappLink = (phone: string, text: string, dialCode: string) => {
  const d = phone.replace(/\D/g, "");
  return `https://wa.me/${d.startsWith("0") ? dialCode + d.slice(1) : d}?text=${encodeURIComponent(text)}`;
};

/** Everyone who wants texts and was not wished for this day yet. */
const fresh = (d: Data, id: string) => {
  const day = d.holidays.find((h) => h.id === id);
  const wished = new Set(day ? d.sends.filter((s) => s.holiday === `${day.id}-${day.date.slice(0, 4)}`).flatMap((s) => s.keys ?? []) : []);
  return new Set(d.customers.filter((c) => !c.stopped && !wished.has(c.key)).map((c) => c.key));
};

export default function GreetingsPage() {
  const { showToast } = useDashboard();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  // A holiday's id, "promo" or "own".
  const [about, setAbout] = useState("");
  const [text, setText] = useState("");
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [online, setOnline] = useState(false);
  const [query, setQuery] = useState("");
  const [allDays, setAllDays] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch("/api/greetings", { cache: "no-store" }).catch(() => null);
    const body = (await r?.json().catch(() => null)) as (Data & { message?: string }) | null;
    if (!r?.ok || !body) { setError(body?.message ?? "Could not load this page. Try again."); return null; }
    setData(body);
    return body;
  }, []);

  const choose = useCallback((d: Data, id: string) => {
    setAbout(id);
    setText(d.holidays.find((h) => h.id === id)?.sms ?? "");
    setTicked(fresh(d, id));
  }, []);

  useEffect(() => {
    const t = setTimeout(() => void load().then((d) => {
      if (!d) return;
      const asked = new URLSearchParams(window.location.search).get("day");
      choose(d, d.holidays.find((h) => h.id === asked)?.id ?? d.holidays[0]?.id ?? "own");
    }), 0);
    return () => clearTimeout(t);
  }, [load, choose]);

  const sending = data?.sends.some((s) => !s.done) ?? false;
  useEffect(() => {
    if (!sending) return;
    const t = setInterval(() => void load(), 2500);
    return () => clearInterval(t);
  }, [sending, load]);

  const day = data?.holidays.find((h) => h.id === about);
  const wished = useMemo(() => new Set(day ? data!.sends.filter((s) => s.holiday === `${day.id}-${day.date.slice(0, 4)}`).flatMap((s) => s.keys ?? []) : []), [data, day]);

  if (error) return <p className={`${CARD} p-6 text-sm text-ink-2`} data-testid="greetings-off">{error}</p>;
  if (!data) return <p className="p-6 text-sm text-muted">Loading…</p>;

  const q = query.trim().toLowerCase();
  const found = data.customers.filter((c) => !q || c.phone.includes(q) || c.packageName.toLowerCase().includes(q));
  const free = found.filter((c) => !c.stopped);
  const allTicked = free.length > 0 && free.every((c) => ticked.has(c.key));
  // Offers and own words go only to the online buyers who ticked "Send me offers".
  const buyers = day ? data.online : data.onlineOffers;
  const people = data.customers.filter((c) => !c.stopped && ticked.has(c.key)).length + (online ? buyers : 0);
  const { parts, left } = smsParts(text);

  const tick = (keys: string[], on: boolean) => setTicked((now) => { const next = new Set(now); for (const k of keys) { if (on) next.add(k); else next.delete(k); } return next; });

  async function post(body: Record<string, unknown>) {
    const r = await fetch("/api/greetings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const answer = (await r?.json().catch(() => null)) as { message?: string } | null;
    if (!r?.ok) showToast(answer?.message ?? "No connection to the server. Try again.");
    return !!r?.ok;
  }
  async function send() {
    const total = people * parts;
    if (!(await askConfirm(`Send this SMS to ${people} ${people === 1 ? "person" : "people"}? It uses ${total} SMS from your SMS account.`, "Send", { calm: true }))) return;
    setBusy(true);
    if (await post({ action: "send", kind: about === "promo" ? "promo" : "greeting", holiday: day?.id, text, keys: [...ticked], online })) {
      showToast("Sending. You can leave this page.");
      setTicked(new Set());
      setOnline(false);
      await load();
    }
    setBusy(false);
  }
  async function change(body: Record<string, unknown>) {
    if (await post(body)) await load();
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5" data-testid="greetings-page">
      {!data.premium && (
        <section className={`${CARD} flex flex-wrap items-center gap-4 px-4 py-4`} data-testid="greetings-premium">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-soft text-ink"><Star size={18} /></span>
          <p className="min-w-0 flex-1 basis-64 text-sm text-ink-2">
            <b className="block text-base text-ink">Customer wishes is a premium feature</b>
            {data.price > 0 ? `${billingMoney(data.price, data.currency)}, paid once. Then you can text your customers and show a wish on your login page.` : "Ask HotspotPro support to switch it on for your business."}
          </p>
          <Link href={data.price > 0 ? "/dashboards/payments" : "/dashboards/support"} className="rounded-lg bg-primary px-4 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover" data-testid="greetings-buy">{data.price > 0 ? "Buy it" : "Contact support"}</Link>
        </section>
      )}
      {data.premium && !data.smsReady && (
        <p className={`${CARD} flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm text-ink`} data-testid="greetings-no-sms">
          Connect your SMS account to text your customers.
          <Link href="/dashboards/settings/sms" className="rounded-lg bg-primary px-3.5 py-2 text-sm font-bold text-on-primary hover:bg-primary-hover">Connect SMS</Link>
        </p>
      )}

      <section className={CARD}>
        <div className={HEAD}>
          <h2 className="flex items-center gap-2 text-base font-bold text-ink">
            Wish your customers
            <InfoTip>Pick a celebration, an offer, or write your own words. Then tick who gets it. Each SMS is paid from your own SMS account. Send offers only to people who agreed to get them.</InfoTip>
          </h2>
        </div>
        <div className="space-y-4 p-4">
          <div className="flex flex-wrap gap-2" data-testid="greeting-kinds">
            {data.holidays.slice(0, 5).concat(day && data.holidays.indexOf(day) >= 5 ? [day] : []).map((h) => (
              <button key={h.id} type="button" onClick={() => choose(data, h.id)} className={chip(about === h.id)}>
                {h.sticker} {h.name} <span className="font-normal text-muted">{dayText(h.date, { year: undefined })}</span>
              </button>
            ))}
            <button type="button" data-testid="kind-promo" onClick={() => choose(data, "promo")} className={chip(about === "promo")}><Megaphone size={15} /> Offer</button>
            <button type="button" data-testid="kind-own" onClick={() => choose(data, "own")} className={chip(about === "own")}><PencilLine size={15} /> My own words</button>
          </div>
          <div>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={480}
              rows={3}
              aria-label="Message"
              data-testid="greeting-text"
              placeholder={about === "promo" ? "Your offer, e.g. This weekend: 1 day of WiFi at half price. Ask at the counter." : "Your message"}
              className="w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-sm text-ink outline-none focus:border-focus"
            />
            <p className="text-xs text-muted" data-testid="greeting-parts">{text ? `${parts} SMS for each person, ${left} characters left in ${parts === 1 ? "it" : "the last one"}.` : "Say who you are in the message."}</p>
          </div>
        </div>
      </section>

      <WishOnPortal key={`${about}|${data.portal?.updatedAt ?? ""}|${data.portal?.on ?? false}`} saved={data.portal} day={day} premium={data.premium} onSave={async (body) => { if (await post({ action: "portal", ...body })) { await load(); return true; } return false; }} />

      <section className={CARD}>
        <div className={HEAD}>
          <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
            Who gets the SMS
            <InfoTip>Your own customers: people who used your vouchers and gave a phone number, and people who bought online from you. The WhatsApp button opens your WhatsApp with the message ready; you press send there.</InfoTip>
          </h3>
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search number or package" aria-label="Search customers" className="h-9 w-56 rounded-lg border border-line bg-surface pl-8 pr-3 text-sm outline-none focus:border-focus" />
          </div>
        </div>
        {data.customers.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted">No customer numbers yet. They come here when you text a voucher or when the login page asks for a phone number.</p>
        ) : (
          <div className="max-h-80 overflow-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="sticky top-0 bg-soft text-xs text-muted">
                <tr>
                  <th className="w-10 px-4 py-2.5"><input type="checkbox" checked={allTicked} onChange={() => tick(free.map((c) => c.key), !allTicked)} aria-label="Tick everyone" data-testid="tick-everyone" className="h-4 w-4 accent-focus" /></th>
                  <th className="px-3 py-2.5 font-semibold">Customer ({found.length})</th>
                  <th className="px-3 py-2.5 font-semibold">Last package</th>
                  <th className="px-3 py-2.5 font-semibold">Last seen</th>
                  <th className="px-3 py-2.5" aria-label="Texts" />
                </tr>
              </thead>
              <tbody>
                {found.slice(0, SHOWN).map((c) => (
                  <tr key={c.key} data-testid="greeting-customer" className="border-t border-line-soft">
                    <td className="px-4 py-2"><input type="checkbox" disabled={c.stopped} checked={!c.stopped && ticked.has(c.key)} onChange={(e) => tick([c.key], e.target.checked)} aria-label={`Tick ${c.phone}`} className="h-4 w-4 accent-focus" /></td>
                    <td className="px-3 py-2 font-semibold text-ink">{c.phone}{wished.has(c.key) && <span className="ml-2 text-xs font-normal text-muted">Wished already</span>}</td>
                    <td className="px-3 py-2 text-ink-2">{c.packageName || "—"}</td>
                    <td className="px-3 py-2 text-muted">{c.lastAtMs ? dayText(c.lastAtMs) : "—"}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right">
                      {data.premium && !c.stopped && text.trim() && (
                        <a href={whatsappLink(c.phone, text, data.dialCode)} target="_blank" rel="noopener noreferrer" data-testid="greeting-whatsapp" className="mr-4 inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-ink hover:underline"><MessageCircle size={13} /> WhatsApp</a>
                      )}
                      <button type="button" data-testid="greeting-stop" onClick={() => void change({ action: "stop", key: c.key, on: !c.stopped })} className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-ink hover:underline">
                        {c.stopped ? "Allow texts again" : <><BellOff size={13} /> No more texts</>}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {found.length > SHOWN && <p className="border-t border-line-soft px-4 py-2.5 text-xs text-muted">The first {SHOWN} are shown. The tick box at the top ticks all {found.length}.</p>}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line p-4">
          {buyers > 0 && (
            <label className="flex cursor-pointer items-center gap-2 text-sm text-ink">
              <input type="checkbox" checked={online} onChange={(e) => setOnline(e.target.checked)} data-testid="greeting-online" className="h-4 w-4 accent-focus" />
              {buyers} who bought online
              <InfoTip align="right">Their numbers are kept private, so you do not see them. A holiday greeting goes to all of them; an offer or your own words only to those who ticked &quot;Send me offers&quot; when they paid.</InfoTip>
            </label>
          )}
          <button type="button" data-testid="greeting-send" disabled={!people || !text.trim() || busy || sending || !data.smsReady || !data.premium} onClick={() => void send()} className="h-10 rounded-lg bg-primary px-4 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-40">
            {sending ? "Sending…" : `Send to ${people}`}
          </button>
        </div>
      </section>

      <section className={CARD}>
        <div className={HEAD}>
          <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
            Send by itself
            <InfoTip>Switch a day on and every customer in your list is texted on that day, once, after 8:00 in the morning. It uses your SMS account. All days are off until you switch them on.</InfoTip>
          </h3>
          {data.holidays.length > 6 && <button type="button" onClick={() => setAllDays(!allDays)} className="text-sm font-semibold text-muted hover:text-ink hover:underline">{allDays ? "Show fewer" : `All ${data.holidays.length} days`}</button>}
        </div>
        <ul className="grid sm:grid-cols-2 lg:grid-cols-3">
          {data.holidays.filter((h, i) => allDays || i < 6 || h.auto).map((h) => (
            <li key={h.id} data-testid="greeting-day" className="flex items-center gap-3 px-4 py-3">
              <span className="text-xl leading-none">{h.sticker}</span>
              <span className="min-w-0 flex-1"><b className="block truncate text-sm text-ink">{h.name}</b><span className="text-xs text-muted">{dayText(h.date)}{h.moon ? ", may move by a day" : ""}</span></span>
              <Toggle on={h.auto} label={`Text customers by itself on ${h.name}`} onChange={(on) => void change({ action: "auto", id: h.id, on })} />
            </li>
          ))}
        </ul>
      </section>

      {data.sends.length > 0 && (
        <section className={CARD}>
          <div className={HEAD}><h3 className="text-sm font-bold text-ink">Sent</h3></div>
          <ul className="divide-y divide-line-soft">
            {data.sends.slice(0, 10).map((s) => (
              <li key={s.id} data-testid="greeting-sent" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 text-sm">
                <span className="min-w-0 flex-1 basis-72 text-ink-2">{s.text}</span>
                <span className="text-xs text-muted">{dateTimeText(s.at)}{s.auto ? ", by itself" : ""}</span>
                <span className="font-semibold text-ink">{s.done ? `${s.sent} of ${s.total} sent` : `Sending… ${s.sent + s.failed} of ${s.total}`}</span>
                {s.detail && <span className="basis-full text-xs text-red-600">{s.detail}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
