"use client";

// Message setup → WhatsApp: the platform's WhatsApp account at Arkesel (KOVA IQ), the number to send from, and the
// approved template for each message with what goes in its {{1}}, {{2}}… places.

import { useEffect, useState, type FormEvent } from "react";

import { confirmThen } from "@/components/dashboard/shared/askConfirm";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { PasswordInput } from "@/components/shared/PasswordInput";
import { CONNECTIONS, type Connections, type WhatsAppUse } from "../connections";
import { Toggle } from "../Toggle";
import { Badge, Card, api, dangerButton, inputClass, primaryButton, quietButton } from "../ui";
import { useAction } from "./useAction";

type Template = { id: string; name: string; language: string; body: string; count: number; problem?: string };
type Options = { inboxes: { id: string; name: string }[]; templates: Template[] };
type Picked = { id: string; fields: string[] };
const USES: { key: WhatsAppUse; title: string }[] = [
  { key: "signup", title: "Sign-up link" },
  { key: "welcome", title: "To new accounts" },
  { key: "voucher", title: "To online voucher buyers" },
];
const label = "block text-xs font-semibold text-ink-2";

export function WhatsAppCard({ data, reload }: { data: Connections; reload: () => Promise<void> }) {
  const w = data.whatsapp;
  const { busy, note, run } = useAction(reload);
  const [org, setOrg] = useState(w.org);
  const [token, setToken] = useState("");
  const [to, setTo] = useState("");

  async function connect(e: FormEvent) {
    e.preventDefault();
    if (await run({ action: "whatsapp", org, token }, "Connected. Now choose the number and the messages.")) setToken("");
  }

  return (
    <Card
      title="WhatsApp account"
      action={<Badge tone={w.connected && w.on ? "green" : "amber"}>{!w.connected ? "Not connected" : w.on ? "Sending" : "Connected, off"}</Badge>}
    >
      <form onSubmit={connect} className="grid items-end gap-3 md:grid-cols-[1fr_1fr_auto]">
        <label className={label}>
          <span className="mb-1 flex items-center gap-1">
            Organization ID
            <InfoTip label="About WhatsApp">
              WhatsApp messages go through KOVA IQ, Arkesel&apos;s WhatsApp service. It is a separate paid plan from the SMS account, and WhatsApp charges for each message too. Sign up
              with Arkesel, connect your WhatsApp Business number there, and get your message templates approved. Then copy the organization ID and make an API token under Settings, API
              Configuration.
            </InfoTip>
          </span>
          <input value={org} onChange={(e) => setOrg(e.target.value.trim())} placeholder="org_…" autoComplete="off" className={inputClass} data-testid="wa-org" />
        </label>
        <label className={label}>
          <span className="mb-1 flex items-center gap-1">API token<InfoTip label="Where to paste the token">Paste it only here, never in a chat or message.</InfoTip></span>
          <PasswordInput value={token} onChange={(e) => setToken(e.target.value)} autoComplete="new-password" placeholder={w.last4 ? `Saved, ending ${w.last4}` : "Paste it here"} className={inputClass} data-testid="wa-token" />
        </label>
        <button type="submit" disabled={busy || !org || (!token && (!w.connected || org === w.org))} className={primaryButton} data-testid="wa-connect">{busy ? "Working…" : w.connected ? "Save" : "Connect"}</button>
      </form>

      {w.connected && <Messages key={w.org} data={data} busy={busy} run={run} />}

      {w.connected && (
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line-soft pt-4">
          {w.on && (
            <>
              <input value={to} onChange={(e) => setTo(e.target.value)} inputMode="tel" placeholder="Your phone number" aria-label="Phone number for the WhatsApp test" className={`${inputClass} max-w-44`} />
              {USES.filter((u) => w.templates[u.key]).map((u) => (
                <button key={u.key} type="button" disabled={busy || to.replace(/\D/g, "").length < 9} className={quietButton} onClick={() => void run({ action: "whatsapp-test", to, use: u.key }, "Test sent. Check WhatsApp on that phone.")}>
                  Test: {u.title.toLowerCase()}
                </button>
              ))}
            </>
          )}
          <button type="button" disabled={busy} className={`${dangerButton} ml-auto`} onClick={() => confirmThen("Disconnect WhatsApp? Messages go by SMS only.", "Disconnect", () => run({ action: "whatsapp-remove" }, "Disconnected."))}>Disconnect</button>
        </div>
      )}
      {note && <p className="mt-3 text-sm font-semibold text-ink" role="status" data-testid="wa-note">{note}</p>}
    </Card>
  );
}

function Messages({ data, busy, run }: { data: Connections; busy: boolean; run: ReturnType<typeof useAction>["run"] }) {
  const w = data.whatsapp;
  const [options, setOptions] = useState<Options | null>(null);
  const [problem, setProblem] = useState("");
  const [inbox, setInbox] = useState(w.inbox);
  const [on, setOn] = useState(w.on);
  const [alsoSms, setAlsoSms] = useState(w.alsoSms);
  const [picked, setPicked] = useState<Partial<Record<WhatsAppUse, Picked>>>(() => ({ ...w.templates }));

  useEffect(() => {
    let live = true;
    api<Options>(CONNECTIONS, { method: "POST", body: JSON.stringify({ action: "whatsapp-options" }) })
      .then((o) => { if (live) { setOptions(o); setInbox((i) => i || o.inboxes[0]?.id || ""); } })
      .catch((e: Error) => { if (live) setProblem(e.message); });
    return () => { live = false; };
  }, []);

  if (problem) return <p className="mt-4 text-sm font-semibold text-red-700">{problem}</p>;
  if (!options) return <p className="mt-4 text-sm text-muted">Reading your WhatsApp numbers and templates…</p>;

  const templateOf = (use: WhatsAppUse) => options.templates.find((t) => t.id === picked[use]?.id);
  const unfinished = USES.some((u) => { const t = templateOf(u.key); return !!t && Array.from({ length: t.count }).some((_, i) => !picked[u.key]?.fields[i]); });

  return (
    <div className="mt-5 space-y-4 border-t border-line-soft pt-4" data-testid="wa-messages">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <label className={`${label} w-full sm:w-72`}>
          <span className="mb-1 block">Send from</span>
          <select value={inbox} onChange={(e) => setInbox(e.target.value)} className={inputClass} data-testid="wa-inbox">
            {!options.inboxes.length && <option value="">No WhatsApp number in KOVA IQ yet</option>}
            {options.inboxes.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
          </select>
        </label>
        <span className="inline-flex items-center gap-2 pb-2 text-sm text-ink-2"><Toggle on={on} onChange={setOn} label="Send WhatsApp messages" testId="wa-on" /> Send WhatsApp messages</span>
        <span className="inline-flex items-center gap-2 pb-2 text-sm text-ink-2">
          <Toggle on={alsoSms} onChange={setAlsoSms} label="Send the SMS too" testId="wa-also" /> Send the SMS too
          <InfoTip label="About sending both">Keep this on so everyone gets the message: a phone number may have no WhatsApp, and we only hear that it was accepted. When it is off, the SMS goes only if WhatsApp refuses the message.</InfoTip>
        </span>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        {USES.map((u) => {
          const t = templateOf(u.key);
          return (
            <div key={u.key} className="min-w-0 space-y-2" data-testid={`wa-${u.key}`}>
              <label className={label}>
                <span className="mb-1 block text-sm font-bold text-ink">{u.title}</span>
                <select
                  value={t?.id ?? ""}
                  onChange={(e) => setPicked((p) => ({ ...p, [u.key]: e.target.value ? { id: e.target.value, fields: [] } : undefined }))}
                  className={inputClass}
                >
                  <option value="">No WhatsApp message (SMS only)</option>
                  {options.templates.map((x) => <option key={x.id} value={x.id} disabled={!!x.problem}>{x.name} ({x.language}){x.problem ? `: ${x.problem}` : ""}</option>)}
                </select>
              </label>
              {t && <p className="whitespace-pre-line rounded-xl bg-soft px-3 py-2 text-sm text-ink-2">{t.body}</p>}
              {t && t.count > 0 && (
                <div className="grid gap-2 sm:grid-cols-2">
                  {Array.from({ length: t.count }).map((_, i) => (
                    <label key={i} className={label}>
                      <span className="mb-1 block">{`{{${i + 1}}} is`}</span>
                      <select
                        value={picked[u.key]?.fields[i] ?? ""}
                        onChange={(e) => setPicked((p) => { const fields = Array.from({ length: t.count }, (_, j) => p[u.key]?.fields[j] ?? ""); fields[i] = e.target.value; return { ...p, [u.key]: { id: t.id, fields } }; })}
                        className={inputClass}
                      >
                        <option value="">Choose…</option>
                        {Object.entries(w.uses[u.key]).map(([k, words]) => <option key={k} value={k}>{words}</option>)}
                      </select>
                    </label>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <button type="button" disabled={busy || !inbox || unfinished} className={primaryButton} data-testid="wa-save" onClick={() => void run({ action: "whatsapp-save", on, inbox, alsoSms, templates: picked }, on ? "Saved. WhatsApp messages are on." : "Saved. WhatsApp messages are off.")}>Save messages</button>
      {!options.templates.length && <p className="text-sm text-muted">No approved template yet. Make one in KOVA IQ; WhatsApp checks it first.</p>}
    </div>
  );
}
