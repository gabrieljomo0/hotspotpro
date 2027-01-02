"use client";

// The built-in holiday calendar: the whole thing on or off, where its greetings show, each day on or off,
// its words, sticker and date, and days of one's own.

import { confirmThen } from "@/components/dashboard/shared/askConfirm";
import { useState } from "react";
import { Pencil, Plus, Search } from "lucide-react";
import { EFFECT_OPTIONS, STICKERS } from "@/components/announcements/announcementStyle";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { dayText } from "@/lib/dates";
import { smsParts } from "@/lib/smsParts";
import { Toggle } from "../Toggle";
import { Card, Loading, api, dangerButton, inputClass, primaryButton, quietButton, useApi } from "../ui";

type Day = {
  id: string; name: string; title: string; message: string; sms: string; sticker: string; effect?: string;
  date: string; from: string; until: string; countries: string[]; except: string[]; own: boolean; off: boolean; edited: boolean; dateSet: boolean; moon: boolean;
};
type Own = { id: string; date: string; days: number; countries: string[] };
type Settings = { off?: boolean; hideSite?: boolean; hideDashboards?: boolean; hidePortals?: boolean; display?: string; smsOff?: boolean; smsOnline?: boolean };
type Data = { year: number; settings: Settings; own: Own[]; days: Day[]; countries: string[] };
type Form = { id?: string; own: boolean; name: string; title: string; message: string; sms: string; sticker: string; effect: string; date: string; yearly: boolean; days: string; countries: string[]; year: string; dateSet: boolean };

const today = () => new Date().toLocaleDateString("en-CA");
const where = (d: Day) => (d.countries.length === 0 ? (d.except.length ? `Everywhere except ${d.except.length} countries` : "Everywhere") : d.countries.length <= 2 ? d.countries.join(", ") : `${d.countries.length} countries`);

export function HolidayCalendar() {
  const [year, setYear] = useState(() => new Date().getFullYear());
  const { data, error, reload } = useApi<Data>(`/api/super/holidays?year=${year}`, 0);
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(false);
  const [more, setMore] = useState(false);
  const [form, setForm] = useState<Form | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  async function change(body: Record<string, unknown>) {
    setBusy(true);
    setProblem("");
    try {
      await api("/api/super/holidays", { method: "POST", body: JSON.stringify(body) });
      await reload();
      return true;
    } catch (e) {
      setProblem((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  const set = (body: Settings) => void change({ action: "settings", ...body });

  function edit(d: Day) {
    const own = data?.own.find((o) => o.id === d.id);
    setProblem("");
    setForm({
      id: d.id, own: d.own, name: d.name, title: d.title, message: d.message, sms: d.sms, sticker: d.sticker, effect: d.effect ?? "",
      date: d.date, yearly: own ? own.date.length === 5 : true, days: String(own?.days ?? 1), countries: own?.countries ?? [], year: d.date.slice(0, 4), dateSet: d.dateSet,
    });
  }
  const blank = () => { setProblem(""); setForm({ own: true, name: "", title: "", message: "", sms: "", sticker: "🎉", effect: "", date: today(), yearly: true, days: "1", countries: [], year: "", dateSet: false }); };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    const original = data?.days.find((d) => d.id === form.id && d.date.startsWith(form.year));
    const words = { id: form.id, title: form.title, message: form.message, sms: form.sms, sticker: form.sticker, effect: form.effect };
    const ok = await change(form.own
      ? { action: form.id ? "edit" : "add", ...words, name: form.name, date: form.yearly ? form.date.slice(5) : form.date, days: Number(form.days), countries: form.countries }
      // The day is only saved when it was changed, so the others keep following the calendar.
      : { action: "edit", ...words, year: form.year, date: form.dateSet || form.date !== original?.date ? form.date : "" });
    if (ok) setForm(null);
  }

  const s = data?.settings ?? {};
  const q = query.trim().toLowerCase();
  const now = today();
  // This year: the next time each day comes, into the new year. Another year, or "Whole year": January to December.
  const wholeYear = all || year !== new Date().getFullYear();
  const nextYear = `${year + 1}${now.slice(4)}`;
  const found = (data?.days ?? []).filter((d) => (wholeYear ? d.date.startsWith(String(year)) : d.until >= now && d.until < nextYear) && (!q || `${d.name} ${d.countries.join(" ")}`.toLowerCase().includes(q)));
  const shown = q || all || more ? found : found.slice(0, 10);
  const field = (label: string, key: "name" | "title" | "message" | "sms", max: number, hint?: string) => form && (
    <label className="block text-sm font-semibold text-ink">
      {label}
      {key === "sms"
        ? <textarea rows={2} className={`${inputClass} mt-1 font-normal`} maxLength={max} value={form.sms} onChange={(e) => setForm({ ...form, sms: e.target.value })} data-testid="hol-sms" />
        : <input className={`${inputClass} mt-1 font-normal`} maxLength={max} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} data-testid={`hol-${key}`} />}
      {hint && <span className="text-xs font-normal text-muted">{hint}</span>}
    </label>
  );

  return (
    <Card
      title="Holiday calendar"
      action={
        <div className="flex items-center gap-3">
          <InfoTip align="right">On every holiday a greeting shows by itself. Each business sees the holidays of its own country, and so do its customers. On the landing page it is the visitor&apos;s country. Islamic days follow the moon and can move by one day: set the date by hand when it is announced.</InfoTip>
          <Toggle on={!s.off} label="Holiday calendar" testId="hol-on" onChange={(on) => set({ off: !on })} />
        </div>
      }
    >
      {!data ? <Loading error={error} /> : (
        <div className="space-y-5" data-testid="holiday-calendar">
          <div className={`flex flex-wrap items-center gap-x-6 gap-y-3 text-sm text-ink ${s.off ? "opacity-50" : ""}`}>
            {([["hideSite", "Landing page"], ["hidePortals", "Captive portals"], ["hideDashboards", "Business and agent dashboards"]] as const).map(([key, label]) => (
              <span key={key} className="flex items-center gap-2"><Toggle on={!s[key]} label={label} testId={`hol-${key}`} onChange={(on) => set({ [key]: !on })} /> {label}</span>
            ))}
            <select value={s.display ?? "strip"} onChange={(e) => set({ display: e.target.value })} aria-label="How it shows on the landing page and captive portals" data-testid="hol-display" className={`${inputClass} max-w-[190px]`}>
              <option value="strip">Strip across the top</option>
              <option value="popup">Pop-up in the middle</option>
              <option value="corner">Card in the corner</option>
            </select>
            <InfoTip label="How it shows">This is for the landing page and captive portals. On dashboards a wish is always a banner at the top: once somebody closes it, it never comes back for them.</InfoTip>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm text-ink">
            <span className="flex items-center gap-2">
              <Toggle on={!s.smsOff} label="Businesses may text their customers" testId="hol-smsOff" onChange={(on) => set({ smsOff: !on })} /> Businesses may text their customers
              <InfoTip>Owners get the page Wish Customers. It is premium: set its price under Receive payments, or give it to a business on that business&apos;s page. The SMS are paid from their own SMS account.</InfoTip>
            </span>
            <span className={`flex items-center gap-2 ${s.smsOff ? "opacity-50" : ""}`}>
              <Toggle on={s.smsOnline !== false} label="Also people who bought online" testId="hol-smsOnline" onChange={(on) => set({ smsOnline: on })} /> Also people who bought online
              <InfoTip>Holiday greetings go to everyone who bought online from that business; offers only to those who ticked &quot;Send me offers&quot;. The business sees how many there are, never the numbers.</InfoTip>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search day or country" aria-label="Search the calendar" data-testid="hol-search" className={`${inputClass} w-60 pl-8`} />
            </div>
            <select value={year} onChange={(e) => { setYear(Number(e.target.value)); setForm(null); }} aria-label="Year" data-testid="hol-year" className={`${inputClass} max-w-[110px]`}>
              {Array.from({ length: 6 }, (_, i) => new Date().getFullYear() + i).map((y) => <option key={y}>{y}</option>)}
            </select>
            <button type="button" className={quietButton} onClick={() => setAll(!all)}>{all ? "Coming days only" : "Whole year"}</button>
            <button type="button" className={`${primaryButton} ml-auto inline-flex items-center gap-1.5`} onClick={blank} data-testid="hol-add"><Plus size={15} /> Add a day</button>
          </div>

          {form && (
            <form onSubmit={(e) => void save(e)} className="space-y-4 rounded-xl border border-line-strong p-4" data-testid="hol-form">
              <div className="grid gap-4 lg:grid-cols-2">
                {form.own ? field("Name", "name", 60) : <p className="self-center text-base font-bold text-ink">{form.name}</p>}
                <div className="flex flex-wrap items-end gap-3">
                  <label className="block text-sm font-semibold text-ink">
                    {form.own ? "Day" : `Day in ${form.year}`}
                    <input type="date" required className={`${inputClass} mt-1 font-normal`} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} data-testid="hol-date" />
                  </label>
                  {form.own && (
                    <>
                      <label className="flex h-11 items-center gap-2 text-sm text-ink"><input type="checkbox" checked={form.yearly} onChange={(e) => setForm({ ...form, yearly: e.target.checked })} data-testid="hol-yearly" /> Every year</label>
                      <label className="block text-sm font-semibold text-ink">Shows for (days)<input type="number" min={1} max={14} className={`${inputClass} mt-1 w-28 font-normal`} value={form.days} onChange={(e) => setForm({ ...form, days: e.target.value })} /></label>
                    </>
                  )}
                </div>
                {field("Greeting", "title", 120)}
                {field("Message", "message", 600)}
              </div>
              {field("SMS to customers", "sms", 480, `{business} becomes the business's name. ${smsParts(form.sms).parts} SMS for each person.`)}
              <div className="flex flex-wrap items-center gap-1.5">
                {[...new Set([...(form.sticker ? [form.sticker] : []), ...STICKERS])].map((x) => (
                  <button key={x} type="button" aria-label={`Sticker ${x}`} aria-pressed={form.sticker === x} onClick={() => setForm({ ...form, sticker: form.sticker === x ? "" : x })} className={`flex h-10 w-10 items-center justify-center rounded-lg border text-xl ${form.sticker === x ? "border-focus bg-tint" : "border-line hover:bg-soft"}`}>{x}</button>
                ))}
                <select aria-label="Falling effect" className={`${inputClass} max-w-[190px]`} value={form.effect} onChange={(e) => setForm({ ...form, effect: e.target.value })} data-testid="hol-effect">
                  {EFFECT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </div>
              {form.own && (
                <div className="flex flex-wrap items-center gap-2 text-sm text-ink">
                  <select value="" aria-label="Add a country" onChange={(e) => e.target.value && setForm({ ...form, countries: [...new Set([...form.countries, e.target.value])] })} className={`${inputClass} max-w-[220px]`}>
                    <option value="">{form.countries.length ? "Add another country" : "Everywhere. Or choose countries"}</option>
                    {data.countries.map((c) => <option key={c}>{c}</option>)}
                  </select>
                  {form.countries.map((c) => <button key={c} type="button" onClick={() => setForm({ ...form, countries: form.countries.filter((x) => x !== c) })} className="rounded-lg border border-line px-3 py-2 font-semibold hover:bg-soft">{c} ×</button>)}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-3">
                <button type="submit" disabled={busy} className={primaryButton} data-testid="hol-save">Save</button>
                <button type="button" className={quietButton} onClick={() => setForm(null)}>Cancel</button>
                {form.id && (form.own
                  ? <button type="button" disabled={busy} className={dangerButton} data-testid="hol-delete" onClick={() => confirmThen("Delete this day? Its greeting stops showing everywhere.", "Delete", () => void change({ action: "delete", id: form.id }).then((ok) => ok && setForm(null)))}>Delete this day</button>
                  : data.days.some((d) => d.id === form.id && (d.edited || d.dateSet)) && <button type="button" disabled={busy} className={quietButton} data-testid="hol-reset" onClick={() => confirmThen("Put this day back as it was? Your own words and date for it are removed.", "Put it back", () => void change({ action: "reset", id: form.id }).then((ok) => ok && setForm(null)))}>Put back as it was</button>)}
              </div>
            </form>
          )}
          {problem && <p role="alert" className="text-sm text-red-600">{problem}</p>}

          <ul className={`divide-y divide-line-soft ${s.off ? "opacity-50" : ""}`}>
            {shown.map((d) => (
              <li key={`${d.id}-${d.date}`} data-testid="hol-row" className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
                <span className="w-7 text-center text-xl leading-none">{d.sticker}</span>
                <span className="min-w-0 flex-1 basis-56"><b className="block text-sm text-ink">{d.name}{d.edited || d.dateSet ? <span className="ml-2 text-xs font-normal text-muted">Edited</span> : null}</b><span className="text-xs text-muted">{where(d)}</span></span>
                <span className="w-36 text-sm text-ink-2">{dayText(d.date)}{d.from <= now && d.until >= now ? <span className="block text-xs text-muted">Today</span> : d.moon && !d.dateSet ? <span className="block text-xs text-muted">May move by a day</span> : null}</span>
                <button type="button" onClick={() => edit(d)} aria-label={`Edit ${d.name}`} data-testid="hol-edit" className="rounded-lg p-2 text-muted hover:bg-soft hover:text-ink"><Pencil size={15} /></button>
                <Toggle on={!d.off} label={`${d.name}, ${where(d)}`} testId="hol-toggle" onChange={(on) => void change({ action: "toggle", id: d.id, on })} />
              </li>
            ))}
            {!shown.length && <li className="py-6 text-sm text-muted">{"Nothing found."}</li>}
          </ul>
          {found.length > shown.length && <button type="button" className={quietButton} onClick={() => setMore(true)}>Show all</button>}
        </div>
      )}
    </Card>
  );
}
