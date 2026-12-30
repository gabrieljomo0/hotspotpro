"use client";

import { useState } from "react";
import Link from "next/link";

import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { Toggle } from "../Toggle";
import { api, inputClass, primaryButton, useApi } from "../ui";

type Alerts = { sms: boolean; email: boolean; phone: string; emailTo: string; smsReady: boolean; emailReady: boolean };

/** Texts and emails to the super admin when something goes off or comes back. */
export function AlertSettings() {
  const { data, reload } = useApi<{ settings: { deviceAlerts: Alerts } }>("/api/super/settings", 0);
  const [phone, setPhone] = useState<string | null>(null);
  const [note, setNote] = useState("");
  if (!data) return null;
  const a = data.settings.deviceAlerts;
  async function save(patch: { sms?: boolean; email?: boolean; phone?: string }) {
    setNote("");
    try {
      await api("/api/super/settings", { method: "PATCH", body: JSON.stringify({ deviceAlerts: patch }) });
      await reload();
      if (patch.phone !== undefined) { setPhone(null); setNote("Saved."); }
    } catch (e) {
      setNote((e as Error).message);
    }
  }
  const setUp = <Link href="/super-admin/message-setup" className="font-semibold text-ink underline">Not connected yet. Set it up</Link>;
  const typed = phone ?? a.phone;
  return (
    <section className="mb-4 flex flex-wrap items-center gap-x-8 gap-y-3 rounded-2xl border border-line bg-surface px-4 py-3 text-sm" data-testid="device-alerts">
      <h2 className="flex items-center gap-1.5 font-bold text-ink">Tell me when something goes off <InfoTip>Covers every business&apos;s routers, access points, links and switches, going off and coming back. A router counts as off after 5 minutes, a device after 3. Changes are put together in one message, at most one every 10 minutes. Texts use your own SMS credit.</InfoTip></h2>
      <div className="flex flex-wrap items-center gap-2">
        <Toggle on={a.sms} onChange={(v) => void save({ sms: v })} label="Text me" testId="alert-sms" />
        <span className="font-semibold text-ink-2">Text</span>
        {a.sms && <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); void save({ phone: typed }); }}>
          <input type="tel" value={typed} onChange={(e) => setPhone(e.target.value)} placeholder="Your phone number" aria-label="Phone number for alerts" className={`${inputClass} w-44! py-1.5!`} />
          {typed !== a.phone && <button type="submit" className={`${primaryButton} py-1.5!`}>Save</button>}
        </form>}
        {a.sms && (!a.smsReady ? setUp : !a.phone && <span className="font-semibold text-ink">Add your number to get texts</span>)}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Toggle on={a.email} onChange={(v) => void save({ email: v })} label="Email me" testId="alert-email" />
        <span className="font-semibold text-ink-2">Email</span>
        {a.email && (a.emailReady ? <span className="text-muted">{a.emailTo}</span> : setUp)}
      </div>
      {note && <span role="status" className="font-semibold text-ink-2">{note}</span>}
    </section>
  );
}
