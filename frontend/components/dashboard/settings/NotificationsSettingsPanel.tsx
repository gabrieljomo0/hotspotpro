"use client";

// Settings → SMS & router alerts: who is texted when a router goes offline or comes back. The server checks every
// router each minute (backend server/alerts.ts) and texts (Settings → SMS) and emails these contacts. A router
// with its own contacts (router page → More → Notification contacts) uses those instead.

import { useState } from "react";
import Link from "next/link";
import { BellRing, Mail, Phone, Router as RouterIcon } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import { usePersistedState } from "../context/usePersistedState";
import { Toggle } from "./SettingsFormControls";
import { InfoTip } from "../shared/InfoTip";
import { useOwnerTexts } from "./OwnerTextsCard";
import type { SmsState } from "./SmsSettingsPanel";

const input = "h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink outline-none focus:border-focus";
const card = "rounded-2xl border border-line bg-surface p-6 shadow-sm";
const list = (text: string) => text.split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean);

export function NotificationsSettingsPanel() {
  const { notificationSettings, updateNotificationSettings, routers, agents } = useDashboard();
  const [sms] = usePersistedState<SmsState | null>("smsSettings", null);
  const { data: texts } = useOwnerTexts();
  const initial = () => ({
    on: notificationSettings.mikrotikStatusEnabled,
    agents: notificationSettings.mikrotikNotifyAgents === true,
    phones: notificationSettings.mikrotikNotificationPhones,
    emails: notificationSettings.mikrotikNotificationEmails,
  });
  const [form, setForm] = useState(initial);
  const start = initial();
  const dirty = form.on !== start.on || form.agents !== start.agents || form.phones !== start.phones || form.emails !== start.emails;
  const badEmail = list(form.emails).find((e) => !e.includes("@"));

  const agentCount = agents.filter((a) => !a.isDefault && a.status === "Active" && routers.some((r) => r.ip === a.routerIp)).length;

  const own = routers.filter((r) => (r.notificationPhones?.length ?? 0) + (r.notificationEmails?.length ?? 0) > 0);
  const usingAccount = routers.length - own.length;

  function save() {
    updateNotificationSettings({
      mikrotikStatusEnabled: form.on,
      mikrotikNotifyAgents: form.agents,
      mikrotikNotificationPhones: list(form.phones).join(", "),
      mikrotikNotificationEmails: list(form.emails).join(", "),
    });
    setForm((f) => ({ ...f, phones: list(f.phones).join(", "), emails: list(f.emails).join(", ") }));
  }

  return (
    <div data-testid="notifications-panel">
      <article className={card}>
        <div className="flex items-start justify-between gap-4">
          <h3 className="flex items-center gap-2 text-lg font-bold text-ink">
            <BellRing size={18} /> When a router goes off
            <InfoTip label="How router alerts work">
              Every minute the server checks when each router last checked in. If one is silent for 5 minutes a text goes out once, and another when
              it comes back. With no phone here, the owner&apos;s own phone gets it. Texts use your SMS gateway above. Without one, HotspotPro
              texts the first phone for you, and the others need SMS you bought. Emails go out when email sending is set up for the platform.
            </InfoTip>
          </h3>
          <Toggle label="When a router goes off" checked={form.on} onChange={() => setForm((f) => ({ ...f, on: !f.on }))} />
        </div>

        <div className={`mt-5 grid gap-4 sm:grid-cols-2 ${form.on ? "" : "opacity-50"}`}>
          <label className="block">
            <span className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-ink-2">
              <Phone size={14} /> Phones
            </span>
            <input data-testid="alert-phones" value={form.phones} disabled={!form.on} onChange={(e) => setForm((f) => ({ ...f, phones: e.target.value }))} placeholder={texts?.phone ? `${texts.phone} (yours)` : "0244123456, 0201234567"} className={input} />
          </label>
          <label className="block">
            <span className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-ink-2">
              <Mail size={14} /> Emails
            </span>
            <input data-testid="alert-emails" value={form.emails} disabled={!form.on} onChange={(e) => setForm((f) => ({ ...f, emails: e.target.value }))} placeholder="you@example.com" className={input} />
          </label>
        </div>
        <p className="mt-2 text-xs text-muted">Separate several with commas. Up to 5 of each get the alert.</p>
        <div className={`mt-4 flex items-center justify-between gap-4 rounded-xl border border-line px-4 py-3 ${form.on ? "" : "opacity-50"}`}>
          <div>
            <p className="text-sm font-bold text-ink">Also text the agents on that router</p>
            <p className="text-xs text-muted">
              Active agents working on the router that went off get the same text, on their alert number or phone.
              {agentCount ? ` ${agentCount} agent${agentCount === 1 ? "" : "s"} now.` : " No active agents on a router yet."}
            </p>
          </div>
          <Toggle label="Also text the agents on that router" checked={form.agents && form.on} onChange={() => form.on && setForm((f) => ({ ...f, agents: !f.agents }))} />
        </div>
        {badEmail && <p className="mt-1 text-xs font-semibold text-red-600">&quot;{badEmail}&quot; is not an email address.</p>}
        {form.on && !sms?.enabled && !texts?.routersFree && !texts?.canBuy && (list(form.phones).length > 0 || form.agents) && (
          <p className="mt-1 text-xs font-semibold text-amber-700">SMS sending is off, so nobody gets these texts until you turn on Send texts above.</p>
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
            onClick={() => setForm(initial())}
            className="rounded-xl border border-line px-4 py-2.5 text-sm font-semibold text-ink-2 disabled:opacity-40"
          >
            Cancel
          </button>
          <button type="button" data-testid="alerts-save" disabled={!dirty || !!badEmail} onClick={save} className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary disabled:opacity-40">
            Save
          </button>
        </div>
      </article>

    </div>
  );
}
