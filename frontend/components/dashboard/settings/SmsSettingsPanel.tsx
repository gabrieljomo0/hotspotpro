"use client";

// Settings → SMS. The gateway the server sends every text through (backend server/sms.ts), a test send,
// and the real log of the last texts. The server knows the same companies (SMS_GATEWAYS in backend server/sms.ts).

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { CheckCircle2, Eye, EyeOff, MessageSquare, RefreshCw, Send, XCircle, MinusCircle } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import { usePersistedState } from "../context/usePersistedState";
import { Toggle } from "./SettingsFormControls";
import { canUse } from "../shared/features";
import { InfoTip } from "../shared/InfoTip";
import { useBilling } from "../shared/useBilling";
import { BuySmsCard } from "./BuySmsCard";
import { useMe } from "../shared/useMe";

type GatewayField = { key: "apiKey" | "apiSecret" | "username"; label: string; secret?: boolean };
type Gateway = { id: string; label: string; signupUrl: string; fields: GatewayField[]; /** Hidden until this feature is released (New features). */ feature?: "arkesel-sms" | "more-sms" };

export const SMS_GATEWAYS: Gateway[] = [
  { id: "arkesel", label: "Arkesel", signupUrl: "https://arkesel.com", feature: "arkesel-sms", fields: [{ key: "apiKey", label: "API Key", secret: true }] },
  {
    id: "hubtel",
    label: "Hubtel (Ghana)",
    signupUrl: "https://hubtel.com",
    fields: [
      { key: "username", label: "Client ID" },
      { key: "apiSecret", label: "Client Secret", secret: true },
    ],
  },
  {
    id: "africastalking",
    label: "Africa's Talking (25+ African countries)",
    signupUrl: "https://africastalking.com",
    fields: [
      { key: "username", label: "Username" },
      { key: "apiKey", label: "API Key", secret: true },
    ],
  },
  { id: "bulkclix", label: "BulkClix (Ghana)", signupUrl: "https://bulkclix.com", feature: "more-sms", fields: [{ key: "apiKey", label: "API Key", secret: true }] },
  { id: "bulksmsnigeria", label: "BulkSMS Nigeria", signupUrl: "https://www.bulksmsnigeria.com", feature: "more-sms", fields: [{ key: "apiKey", label: "API Token", secret: true }] },
  { id: "intouch", label: "InTouch (Rwanda)", signupUrl: "https://www.intouchsms.co.rw", feature: "more-sms", fields: [{ key: "username", label: "Username" }, { key: "apiSecret", label: "Password", secret: true }] },
  { id: "keccel", label: "Keccel (DR Congo)", signupUrl: "https://keccel.com", feature: "more-sms", fields: [{ key: "apiKey", label: "Token", secret: true }] },
  { id: "ugsms", label: "UGSMS (Uganda)", signupUrl: "https://www.ugsms.com", feature: "more-sms", fields: [{ key: "apiKey", label: "API Key", secret: true }] },
  { id: "pandora", label: "Pandora SMS (Uganda)", signupUrl: "https://www.sms.thepandoranetworks.com", feature: "more-sms", fields: [{ key: "username", label: "Username" }, { key: "apiSecret", label: "Password", secret: true }] },
  { id: "julysms", label: "JulySMS (Uganda)", signupUrl: "https://julysms.com", feature: "more-sms", fields: [{ key: "username", label: "Client ID" }, { key: "apiSecret", label: "Client Secret", secret: true }] },
];

export type SmsState = {
  enabled: boolean;
  gateway: string;
  senderId: string;
  creds: Record<string, { apiKey: string; apiSecret: string; username: string }>;
};

export type SmsRecord = { id: string; to: string; text: string; gateway: string; status: "sent" | "failed" | "skipped"; detail: string; createdAt: string };

const EMPTY = { apiKey: "", apiSecret: "", username: "" };
const INITIAL: SmsState = { enabled: false, gateway: "hubtel", senderId: "", creds: {} };
const input = "h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink outline-none focus:border-focus";
const card = "rounded-2xl border border-line bg-surface p-6 shadow-sm";

/** The server's log of texts this business sent (newest first). */
export function useSmsLog() {
  const [rows, setRows] = useState<SmsRecord[] | null>(null);
  const load = useCallback(() => {
    void fetch("/api/sms", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { messages?: SmsRecord[] } | null) => setRows(d?.messages ?? []))
      .catch(() => setRows([]));
  }, []);
  useEffect(load, [load]);
  return { rows, reload: load };
}

export function StatusIcon({ status }: { status: SmsRecord["status"] }) {
  if (status === "sent") return <CheckCircle2 size={15} className="shrink-0 text-green-600" aria-label="Sent" />;
  if (status === "failed") return <XCircle size={15} className="shrink-0 text-red-600" aria-label="Failed" />;
  return <MinusCircle size={15} className="shrink-0 text-muted" aria-label="Not sent (SMS off)" />;
}

export const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** The gateway, then `middle` (router-off texts and sender names), then the log of texts. */
export function SmsSettingsPanel({ middle }: { middle?: ReactNode }) {
  const { showToast, logActivity, branding } = useDashboard();
  const [saved, setSaved] = usePersistedState<SmsState>("smsSettings", INITIAL);
  const [draft, setDraft] = useState<SmsState | null>(null);
  const [shown, setShown] = useState<Record<string, boolean>>({});
  const [error, setError] = useState("");
  const log = useSmsLog();
  const billing = useBilling();
  const [test, setTest] = useState({ to: "", busy: false });

  const view = draft ?? saved;
  // Older accounts may have a gateway that is no longer offered; show the first one instead.
  const me = useMe();
  // Arkesel shows once it is released (Platform Admin → New features), or when it is already in use here.
  const offered = SMS_GATEWAYS.filter((g) => !g.feature || canUse(me, g.feature) || saved.gateway === g.id);
  const gateway = offered.find((g) => g.id === view.gateway) ?? offered.find((g) => g.id === INITIAL.gateway)!;
  const creds = view.creds[gateway.id] ?? EMPTY;
  const dirty = draft !== null && JSON.stringify(draft) !== JSON.stringify(saved);
  const ready = saved.enabled && SMS_GATEWAYS.some((g) => g.id === saved.gateway) && gateway.fields.every((f) => (saved.creds[saved.gateway]?.[f.key] ?? "").trim());

  // SMS bought from HotspotPro are used while the business's own company is off.
  const bought = !saved.enabled && (billing?.sms?.left ?? 0) > 0;

  function edit(change: Partial<SmsState>) {
    setDraft({ ...view, gateway: gateway.id, ...change });
    setError("");
  }

  function save() {
    const missing = view.enabled ? gateway.fields.filter((f) => !creds[f.key].trim()).map((f) => f.label) : [];
    if (missing.length) return setError(`Fill in ${missing.join(" and ")}.`);
    setSaved({ ...view, gateway: gateway.id });
    setDraft(null);
    showToast("SMS settings saved.");
    logActivity("Settings", `Saved SMS settings (${gateway.label}, ${view.enabled ? "on" : "off"}).`);
  }

  async function sendTest() {
    setTest((t) => ({ ...t, busy: true }));
    const res = await fetch("/api/sms", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ to: test.to.trim(), message: `${branding.businessName || "HotspotPro"}: test message. Your SMS gateway works.` }),
    }).catch(() => null);
    const data = (await res?.json().catch(() => null)) as { detail?: string; message?: string } | null;
    setTest((t) => ({ ...t, busy: false }));
    showToast(res?.ok ? "Test sent. Check the phone." : data?.message ?? data?.detail ?? "Could not send.");
    log.reload();
  }

  return (
    <div data-testid="sms-panel" className="space-y-5">
      {billing?.sms && <BuySmsCard billing={billing} sms={billing.sms} ownOn={saved.enabled} />}
      <article className={card} data-testid="sms-credentials">
        <div className="flex items-start justify-between gap-4">
          <h3 className="flex items-center gap-2 text-lg font-bold text-ink">
            <MessageSquare size={18} /> SMS gateway
            <InfoTip label="What is sent by SMS">
              Every text the system sends goes through this gateway: voucher codes after an online purchase, vouchers you or your agents send to a customer,
              router offline alerts, and agents&apos; sales summaries and messages. With SMS off, nothing is sent (unless you
              bought SMS from HotspotPro) and the log below shows &quot;not sent&quot;.
            </InfoTip>
          </h3>
          <span
            data-testid="sms-status"
            className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${ready ? "bg-green-100 text-green-700" : "bg-soft text-muted"}`}
          >
            {ready ? "Sending" : bought ? "Off, using bought SMS" : "Off"}
          </span>
        </div>

        <div className="mt-5 flex items-center gap-3">
          <Toggle label="Send texts" checked={view.enabled} onChange={() => edit({ enabled: !view.enabled })} />
          <span data-testid="sms-enabled-label" className="text-sm font-bold text-ink">
            Send texts
          </span>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <label className="block">
            <span className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-ink-2">
              Gateway
              <InfoTip label="Getting the keys">
                Create an account with the provider ({gateway.signupUrl.replace("https://", "")}), open its API settings, and copy the keys here. Messages are
                charged by the provider from your account with them.
              </InfoTip>
            </span>
            <select data-testid="sms-gateway" value={gateway.id} onChange={(e) => edit({ gateway: e.target.value })} className={input}>
              {offered.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.label}
                </option>
              ))}
            </select>
          </label>
          {gateway.fields.map((field) => {
            const key = `${gateway.id}-${field.key}`;
            const visible = !field.secret || shown[key];
            return (
              <label key={key} className="block">
                <span className="mb-1.5 block text-sm font-semibold text-ink-2">{field.label}</span>
                <div className="flex h-11 items-center rounded-xl border border-line bg-surface focus-within:border-focus">
                  <input
                    data-testid={`sms-${field.key}`}
                    type={visible ? "text" : "password"}
                    value={creds[field.key]}
                    onChange={(e) => edit({ creds: { ...view.creds, [gateway.id]: { ...creds, [field.key]: e.target.value } } })}
                    autoComplete="off"
                    className="h-full min-w-0 flex-1 bg-transparent px-3 text-sm text-ink outline-none"
                  />
                  {field.secret && (
                    <button
                      type="button"
                      aria-label={shown[key] ? "Hide" : "Show"}
                      onClick={() => setShown((c) => ({ ...c, [key]: !c[key] }))}
                      className="flex h-full w-11 items-center justify-center text-muted hover:text-ink"
                    >
                      {shown[key] ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  )}
                </div>
              </label>
            );
          })}
          <label className="block">
            <span className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-ink-2">
              Sender ID
              <InfoTip label="About the Sender ID">
                {gateway.id === "bulkclix" ? "For BulkClix, paste the long ID of a sender it approved, not the name. For the others: " : ""}The name the phone shows as the sender, up to 11 letters. Most networks only allow a Sender ID you registered with the provider. Empty uses
                &quot;HotspotPro&quot;. The name written at the start of each message is set under Name customers see, below.
              </InfoTip>
            </span>
            <input data-testid="sms-sender" value={view.senderId} maxLength={gateway.id === "bulkclix" ? 40 : 11} onChange={(e) => edit({ senderId: e.target.value })} placeholder="HotspotPro" className={input} />
          </label>
        </div>

        {error && (
          <p data-testid="sms-errors" className="mt-3 text-xs font-semibold text-red-600">
            {error}
          </p>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" disabled={!dirty} onClick={() => (setDraft(null), setError(""))} className="rounded-xl border border-line px-4 py-2.5 text-sm font-semibold text-ink-2 disabled:opacity-40">
            Cancel
          </button>
          <button type="button" data-testid="sms-save" disabled={!dirty} onClick={save} className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary disabled:opacity-40">
            Save
          </button>
        </div>
      </article>

      {middle}

      <article className={card} data-testid="sms-log">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="text-lg font-bold text-ink">Recent texts</h3>
          <button type="button" onClick={log.reload} aria-label="Refresh" className="rounded-lg p-1.5 text-muted hover:bg-soft hover:text-ink">
            <RefreshCw size={15} />
          </button>
          <span className="flex-1" />
          <div className="flex w-full gap-2 sm:w-96">
          <input
            data-testid="sms-test-to"
            type="tel"
            value={test.to}
            onChange={(e) => setTest((t) => ({ ...t, to: e.target.value }))}
            placeholder="Your phone, to send a test"
            className={input}
          />
          <button
            type="button"
            data-testid="sms-test-send"
            disabled={(!ready && !bought) || dirty || test.busy || test.to.replace(/\D/g, "").length < 9}
            onClick={() => void sendTest()}
            title={!ready && !bought ? "Turn SMS on and save the gateway keys first" : dirty ? "Save first" : undefined}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-bold text-on-primary disabled:opacity-40"
          >
            <Send size={14} /> {test.busy ? "Sending…" : "Test"}
          </button>
          </div>
        </div>
        <ul className="mt-4 max-h-[26rem] divide-y divide-line overflow-y-auto">
          {log.rows === null ? (
            <li className="py-6 text-center text-sm text-muted">Loading…</li>
          ) : log.rows.length === 0 ? (
            <li className="py-6 text-center text-sm text-muted">No texts yet.</li>
          ) : (
            log.rows.slice(0, 30).map((m) => (
              <li key={m.id} className="flex gap-2.5 py-2.5" title={m.status === "sent" ? undefined : m.detail}>
                <StatusIcon status={m.status} />
                <div className="min-w-0 flex-1">
                  <p className="flex justify-between gap-2 text-xs text-muted">
                    <span className="font-semibold text-ink-2">{m.to}</span>
                    <span>{when(m.createdAt)}</span>
                  </p>
                  <p className="truncate text-sm text-ink">{m.text}</p>
                  {m.status !== "sent" && <p className="truncate text-xs text-muted">{m.detail}</p>}
                </div>
              </li>
            ))
          )}
        </ul>
      </article>
    </div>
  );
}
