"use client";

// Settings → Notifications: who hears when a router goes offline or comes back. The server checks every
// router each minute (backend server/alerts.ts) and texts (Settings → SMS) and emails these contacts. A router
// with its own contacts (router page → More → Notification contacts) uses those instead.

import { useState } from "react";
import Link from "next/link";
import { BellRing, Mail, Phone, RefreshCw, Router as RouterIcon } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import { usePersistedState } from "../context/usePersistedState";
import { Toggle } from "./SettingsFormControls";
import { InfoTip } from "../shared/InfoTip";
import { StatusIcon, useSmsLog, when, type SmsState } from "./SmsSettingsPanel";

const input = "h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink outline-none focus:border-focus";
const card = "rounded-2xl border border-line bg-surface p-6 shadow-sm";
const list = (text: string) => text.split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean);

export function NotificationsSettingsPanel() {
  const { notificationSettings, updateNotificationSettings, routers } = useDashboard();
  const [sms] = usePersistedState<SmsState | null>("smsSettings", null);
  const [form, setForm] = useState({
    on: notificationSettings.mikrotikStatusEnabled,
    phones: notificationSettings.mikrotikNotificationPhones,
    emails: notificationSettings.mikrotikNotificationEmails,
  });
  const dirty =
    form.on !== notificationSettings.mikrotikStatusEnabled ||
    form.phones !== notificationSettings.mikrotikNotificationPhones ||
    form.emails !== notificationSettings.mikrotikNotificationEmails;
  const badEmail = list(form.emails).find((e) => !e.includes("@"));

  const log = useSmsLog();
  const alerts = (log.rows ?? []).filter((m) => /^HotspotPro: .+ is (OFFLINE|back ONLINE)/.test(m.text));

  const own = routers.filter((r) => (r.notificationPhones?.length ?? 0) + (r.notificationEmails?.length ?? 0) > 0);
  const usingAccount = routers.length - own.length;

  function save() {
    updateNotificationSettings({
      mikrotikStatusEnabled: form.on,
      mikrotikNotificationPhones: list(form.phones).join(", "),
      mikrotikNotificationEmails: list(form.emails).join(", "),
    });
    setForm((f) => ({ ...f, phones: list(f.phones).join(", "), emails: list(f.emails).join(", ") }));
  }

  return (
    <div data-testid="notifications-panel" className="grid gap-5 xl:grid-cols-[1.15fr_1fr]">
      <article className={card}>
        <div className="flex items-start justify-between gap-4">
          <h3 className="flex items-center gap-2 text-lg font-bold text-ink">
            <BellRing size={18} /> Router offline alerts
            <InfoTip label="How router alerts work">
              Every minute the server checks when each router last checked in. If one is silent for 5 minutes you get one alert, and another when it
              comes back. Texts go through Settings → SMS; emails go out when email sending is set up for the platform.
            </InfoTip>
          </h3>
          <Toggle checked={form.on} onChange={() => setForm((f) => ({ ...f, on: !f.on }))} />
        </div>

        <div className={`mt-5 grid gap-4 sm:grid-cols-2 ${form.on ? "" : "opacity-50"}`}>
          <label className="block">
            <span className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-ink-2">
              <Phone size={14} /> Phones
            </span>
            <input data-testid="alert-phones" value={form.phones} disabled={!form.on} onChange={(e) => setForm((f) => ({ ...f, phones: e.target.value }))} placeholder="0244123456, 0201234567" className={input} />
          </label>
          <label className="block">
            <span className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-ink-2">
              <Mail size={14} /> Emails
            </span>
            <input data-testid="alert-emails" value={form.emails} disabled={!form.on} onChange={(e) => setForm((f) => ({ ...f, emails: e.target.value }))} placeholder="you@example.com" className={input} />
          </label>
        </div>
        <p className="mt-2 text-xs text-muted">Separate several with commas. Up to 5 of each get the alert.</p>
        {badEmail && <p className="mt-1 text-xs font-semibold text-red-600">&quot;{badEmail}&quot; is not an email address.</p>}
        {form.on && !sms?.enabled && list(form.phones).length > 0 && (
          <p className="mt-1 text-xs font-semibold text-amber-700">SMS is off, so the phones above get nothing until you turn it on under SMS.</p>
        )}

        <div className="mt-5 flex items-center justify-between gap-3 rounded-xl bg-soft px-4 py-3 text-sm">
          <span className="flex items-center gap-2 text-ink-2">
            <RouterIcon size={15} />
            {routers.length === 0
              ? "No routers yet."
              : `${usingAccount} of ${routers.length} router${routers.length === 1 ? "" : "s"} use these contacts`}
          </span>
          {own.length > 0 && (
            <span className="flex items-center gap-1 text-xs text-muted">
              {own.length} with their own
              <InfoTip label="Routers with their own contacts">
                {own.map((r) => (
                  <Link key={r.ip} href={`/dashboards/configuration/routers/${encodeURIComponent(r.ip)}`} className="block underline">
                    {r.name}
                  </Link>
                ))}
              </InfoTip>
            </span>
          )}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            disabled={!dirty}
            onClick={() =>
              setForm({ on: notificationSettings.mikrotikStatusEnabled, phones: notificationSettings.mikrotikNotificationPhones, emails: notificationSettings.mikrotikNotificationEmails })
            }
            className="rounded-xl border border-line px-4 py-2.5 text-sm font-semibold text-ink-2 disabled:opacity-40"
          >
            Cancel
          </button>
          <button type="button" data-testid="alerts-save" disabled={!dirty || !!badEmail} onClick={save} className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary disabled:opacity-40">
            Save
          </button>
        </div>
      </article>

      <article className={`${card} flex flex-col`} data-testid="alert-history">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-lg font-bold text-ink">Alerts sent by text</h3>
          <button type="button" onClick={log.reload} aria-label="Refresh" className="rounded-lg p-1.5 text-muted hover:bg-soft hover:text-ink">
            <RefreshCw size={15} />
          </button>
        </div>
        <ul className="mt-3 max-h-[22rem] flex-1 divide-y divide-line overflow-y-auto">
          {log.rows === null ? (
            <li className="py-6 text-center text-sm text-muted">Loading…</li>
          ) : alerts.length === 0 ? (
            <li className="py-6 text-center text-sm text-muted">No router alerts yet.</li>
          ) : (
            alerts.slice(0, 30).map((m) => (
              <li key={m.id} className="flex gap-2.5 py-2.5" title={m.status === "sent" ? undefined : m.detail}>
                <StatusIcon status={m.status} />
                <div className="min-w-0 flex-1">
                  <p className="flex justify-between gap-2 text-xs text-muted">
                    <span className="font-semibold text-ink-2">{m.to}</span>
                    <span>{when(m.createdAt)}</span>
                  </p>
                  <p className="truncate text-sm text-ink">{m.text.replace(/^HotspotPro: /, "").split(" (")[0].replace(/\.$/, "")}</p>
                </div>
              </li>
            ))
          )}
        </ul>
      </article>
    </div>
  );
}
