"use client";

// What a customer sees when their time or data is about to finish, and whether they may choose auto renew.
// Each change is saved at once.

import { useEffect, useState, type ReactNode } from "react";

import { useDashboard } from "../context/DashboardContext";
import { InfoTip } from "../shared/InfoTip";
import { Toggle } from "./SettingsFormControls";

type Settings = { enabled: boolean; minutes: number; megabytes: number; openPage: boolean; sms: boolean; autoRenew: boolean };

function Row({ title, help, children }: { title: string; help: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-t border-line-soft py-3 first:border-t-0">
      <p className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-ink">{title} <InfoTip label={`About ${title}`}>{help}</InfoTip></p>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export function RunningOutSettingsPanel() {
  const { showToast } = useDashboard();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [released, setReleased] = useState(true);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    void fetch("/api/running-out").then(async (r) => {
      const body = await r.json();
      if (!r.ok) return setProblem(body.message ?? "This could not be loaded.");
      setSettings(body.settings);
      setReleased(body.released);
    }).catch(() => setProblem("This could not be loaded. Check your internet."));
  }, []);

  async function save(change: Partial<Settings>) {
    const before = settings;
    if (!before) return;
    setSettings({ ...before, ...change });
    const r = await fetch("/api/running-out", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(change) }).catch(() => null);
    const body = await r?.json().catch(() => null);
    if (r?.ok && body?.settings) { setSettings(body.settings); showToast("Saved."); }
    else { setSettings(before); showToast(body?.message ?? "Not saved. Check your internet."); }
  }

  if (problem) return <p className="text-sm text-muted">{problem}</p>;
  if (!settings) return <p className="text-sm text-muted">Loading…</p>;
  const number = (key: "minutes" | "megabytes", unit: string, max: number) => (
    <label className="flex items-center gap-2 text-sm text-ink-2">
      <input type="number" min={1} max={max} key={settings[key]} defaultValue={settings[key]} aria-label={`${key} left`} onBlur={(e) => { const n = Math.round(Number(e.target.value)); if (n >= 1 && n <= max && n !== settings[key]) void save({ [key]: n }); else e.target.value = String(settings[key]); }} className="h-10 w-24 rounded-lg border border-line-strong bg-surface px-3 text-center text-sm text-ink outline-none focus:border-focus" />
      {unit}
    </label>
  );

  return (
    <div data-testid="running-out-settings" className="rounded-2xl border border-line bg-surface px-5 py-2">
      {!released && <p className="py-2 text-sm font-semibold text-muted">Not switched on for this business yet. Nothing is shown to customers.</p>}
      <Row title="Tell customers before it finishes" help="Someone who is online and has little time or data left sees a message with what is left, Top up and Buy more. Top up adds to the voucher they are using.">
        <Toggle label="Tell customers before it finishes" checked={settings.enabled} onChange={() => void save({ enabled: !settings.enabled })} />
      </Row>
      {settings.enabled && (
        <>
          <Row title="Time left" help="A short voucher is told later: never before three quarters of it is used.">{number("minutes", "min", 1440)}</Row>
          <Row title="Data left" help="A small voucher is told later: never before three quarters of it is used.">{number("megabytes", "MB", 10_000)}</Row>
          <Row title="Open it on their phone" help="The router opens the login page on the phone, once, and the message is on it. The internet stops for that moment. If the customer does nothing, the router puts the phone back online after about a minute. Off: they see it only on the page with their voucher details. Works on MikroTik routers.">
            <Toggle label="Open it on their phone" checked={settings.openPage} onChange={() => void save({ openPage: !settings.openPage })} />
          </Row>
          <Row title="Send a text too" help="To the number they paid with or gave with the voucher. Uses your own SMS account, or the SMS you bought, so each text costs you.">
            <Toggle label="Send a text too" checked={settings.sms} onChange={() => void save({ sms: !settings.sms })} />
          </Row>
          <Row title="Auto renew" help="Customers who buy online can choose it. When little is left, the payment request comes to their phone by itself. After they approve it, the same voucher carries on. After two requests that are not approved it goes off.">
            <Toggle label="Auto renew" checked={settings.autoRenew} onChange={() => void save({ autoRenew: !settings.autoRenew })} />
          </Row>
        </>
      )}
    </div>
  );
}
