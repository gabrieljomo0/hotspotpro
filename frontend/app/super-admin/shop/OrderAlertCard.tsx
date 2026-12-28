"use client";

// Super admin → Shop → Orders: the text and email the super admin gets for every order, and how fast they deliver.

import Link from "next/link";
import { useState } from "react";

import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { Toggle } from "../Toggle";
import { api, inputClass, primaryButton, quietButton } from "../ui";

export type OrderAlerts = { sms: boolean; email: boolean; hours: number; phone: string; whatsapp: string; emailTo: string; smsReady: boolean; emailReady: boolean };
const HOURS: [number, string][] = [[6, "6 hours"], [12, "12 hours"], [24, "1 day"], [48, "2 days"], [72, "3 days"], [168, "1 week"]];

export function OrderAlertCard({ alerts: a, reload }: { alerts: OrderAlerts; reload: () => Promise<void> }) {
  const [phone, setPhone] = useState<string | null>(null);
  const [wa, setWa] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const post = async (body: Record<string, unknown>, done: string) => {
    setNote(""); setBusy(true);
    try { await api("/api/super/shop", { method: "POST", body: JSON.stringify(body) }); setPhone(null); setWa(null); setNote(done); await reload(); }
    catch (e) { setNote((e as Error).message); }
    finally { setBusy(false); }
  };
  const save = (alerts: Record<string, unknown>) => void post({ action: "alerts", alerts }, "Saved.");
  const setUp = <Link href="/super-admin/message-setup" className="font-semibold text-ink underline">Not connected yet. Set it up</Link>;
  const typed = phone ?? a.phone;
  const works = (a.sms && a.smsReady && !!a.phone) || (a.email && a.emailReady && !!a.emailTo);
  return (
    <section className="mb-4 rounded-2xl border border-line bg-surface px-4 py-3 text-sm" data-testid="order-alerts">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <h2 className="flex items-center gap-1.5 font-bold text-ink">Tell me about every order <InfoTip>You get the items, the amount, paid or not, the buyer&apos;s phone and where to deliver. An order paid online is sent when the money is in; one paid on delivery as soon as it is placed. If it is still not on its way when a quarter of the time is left, you are reminded once. Texts use your own SMS credit.</InfoTip></h2>
        <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); save({ whatsapp: wa ?? "" }); }}>
          <span className="flex items-center gap-1.5 font-semibold text-ink-2">WhatsApp <InfoTip>When a buyer has ordered or paid, their WhatsApp opens with the whole invoice written to this number: payment, items and where to deliver. They press send and it reaches you. Type your number, or paste your wa.me link. A buyer can change the words before sending, so check here that an order is paid before you send it out.</InfoTip></span>
          <input value={wa ?? (a.whatsapp ? `+${a.whatsapp}` : "")} onChange={(e) => setWa(e.target.value)} placeholder="Your number or link" aria-label="WhatsApp number or link for invoices" className={`${inputClass} w-52! py-1.5!`} data-testid="order-whatsapp-number" />
          {wa !== null && <button type="submit" disabled={busy} className={`${primaryButton} py-1.5!`} data-testid="order-whatsapp-save">Save</button>}
        </form>
        <div className="flex flex-wrap items-center gap-2">
          <Toggle on={a.sms} onChange={(sms) => save({ sms })} label="Text me" testId="order-alert-sms" />
          <span className="font-semibold text-ink-2">Text</span>
          {a.sms && (
            <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); save({ phone: typed }); }}>
              <input type="tel" value={typed} onChange={(e) => setPhone(e.target.value)} placeholder="Your phone number" aria-label="Phone number for orders" className={`${inputClass} w-44! py-1.5!`} data-testid="order-alert-phone" />
              {typed !== a.phone && <button type="submit" disabled={busy} className={`${primaryButton} py-1.5!`}>Save</button>}
            </form>
          )}
          {a.sms && (!a.smsReady ? setUp : !a.phone && <span className="font-semibold text-ink">Add your number to get texts</span>)}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Toggle on={a.email} onChange={(email) => save({ email })} label="Email me" testId="order-alert-email" />
          <span className="font-semibold text-ink-2">Email</span>
          {a.email && (a.emailReady ? <span className="text-muted">{a.emailTo}</span> : setUp)}
        </div>
        <label className="flex items-center gap-2 font-semibold text-ink-2">Deliver within
          <select value={a.hours} onChange={(e) => save({ hours: Number(e.target.value) })} className={`${inputClass} w-auto! py-1.5!`} data-testid="order-alert-hours">
            {HOURS.map(([h, name]) => <option key={h} value={h}>{name}</option>)}
          </select>
        </label>
        {works && <button type="button" disabled={busy} className={`${quietButton} py-1.5!`} onClick={() => void post({ action: "testAlert" }, "Sent. Check your phone or email.")}>Send me a test</button>}
        {note && <span role="status" className="font-semibold text-ink-2">{note}</span>}
      </div>
      {!works && a.whatsapp && <p className="mt-2 font-semibold text-ink-2">Buyers send you the invoice on WhatsApp. Connect text or email too, in case one does not press send.</p>}
      {!works && !a.whatsapp && <p className="mt-2 font-semibold text-red-700" data-testid="order-alerts-off">You are not told about orders yet. They still show here and under Requests.</p>}
    </section>
  );
}
