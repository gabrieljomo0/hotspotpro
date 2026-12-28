"use client";

// Super admin → Help tickets: AI support for business owners. The key is pasted here (it is kept encrypted and
// never shown again), then the switch turns the chat on or off for every business.

import { useState, type FormEvent } from "react";
import { ExternalLink } from "lucide-react";

import { confirmThen } from "@/components/dashboard/shared/askConfirm";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { PasswordInput } from "@/components/shared/PasswordInput";
import { CONNECTIONS, type Connections } from "../connections";
import { Toggle } from "../Toggle";
import { Badge, Card, Loading, api, dangerButton, inputClass, primaryButton, quietButton, useApi } from "../ui";

const STEPS: { title: string; text: string; href?: string; link?: string }[] = [
  { title: "Add credit", text: "Sign in to Claude Platform and add some credit. It is separate from a Claude chat plan like Pro or Max.", href: "https://platform.claude.com/settings/billing", link: "Open billing" },
  { title: "Create a key", text: "Press Create key (then Somewhere else, if it asks). Name it HotspotPro, choose one workspace under Scope, not Organization, and copy it. It is shown only once.", href: "https://platform.claude.com/keys/api-keys", link: "Open API keys" },
  { title: "Paste it below", text: "Press Connect. The key is checked first, then AI support is on for every business. If you gave the key an end date, add a new one before then." },
];

export function AiCard() {
  const { data, error, reload } = useApi<Connections>(CONNECTIONS);
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  if (!data) return <Card title="AI support"><Loading error={error} /></Card>;
  const { ai } = data;
  const working = ai.connected && ai.on;

  async function run(body: Record<string, unknown>, done: string) {
    setBusy(true);
    setNote("");
    try {
      const r = await api<{ reply?: string }>(CONNECTIONS, { method: "POST", body: JSON.stringify(body) });
      setNote(r.reply ? `It answered: ${r.reply}` : done);
      await reload();
      return true;
    } catch (e) {
      setNote((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    if (await run({ action: "ai", apiKey: apiKey.trim() }, "Connected. Business owners can ask AI support now.")) setApiKey("");
  }

  return (
    <Card
      title="AI support"
      action={
        <span className="flex items-center gap-3">
          <Badge tone={working ? "green" : "amber"}>{working ? "On" : ai.connected ? "Off" : "Needs a key"}</Badge>
          {ai.connected && <Toggle on={ai.on} label="AI support" testId="ai-on" onChange={(on) => (on ? void run({ action: "ai-switch", on }, "AI support is on.") : confirmThen("Turn off AI support? Business owners can then only write to you.", "Turn it off", () => run({ action: "ai-switch", on }, "AI support is off.")))} />}
        </span>
      }
    >
      {!ai.connected && (
        <ol className="mb-5 grid gap-3 md:grid-cols-3" data-testid="ai-steps">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex flex-col items-start gap-1 rounded-xl border border-line p-4">
              <span className="text-sm font-bold text-ink">{i + 1}. {s.title}</span>
              <span className="flex-1 text-sm text-muted">{s.text}</span>
              {s.href && <a href={s.href} target="_blank" rel="noreferrer" className={`${quietButton} mt-2 inline-flex items-center gap-2`}>{s.link} <ExternalLink size={14} /></a>}
            </li>
          ))}
        </ol>
      )}
      <form onSubmit={save} className="flex flex-wrap items-end gap-3" data-testid="ai-card">
        <label className="block min-w-0 flex-1 basis-72 text-xs font-semibold text-ink-2">
          <span className="mb-1 flex items-center gap-1">
            Claude API key
            <InfoTip label="About the key">Answers owners&apos; questions about how HotspotPro works, day and night. Each answer is paid from the credit on your Claude Platform account. The key is kept locked and is never shown again. Paste it only here, never in a chat or message.</InfoTip>
          </span>
          <PasswordInput value={apiKey} onChange={(e) => setApiKey(e.target.value)} autoComplete="new-password" placeholder={ai.last4 ? `Saved, ending ${ai.last4}` : ai.source === "server" ? "Set on the server" : "sk-ant-…"} className={inputClass} data-testid="ai-key" />
        </label>
        <button type="submit" disabled={busy || !apiKey.trim()} className={primaryButton} data-testid="ai-save">{busy ? "Working…" : ai.connected ? "Change key" : "Connect"}</button>
        {working && <button type="button" disabled={busy} className={quietButton} onClick={() => void run({ action: "ai-test" }, "")} data-testid="ai-test">Try it</button>}
        {ai.source === "saved" && <button type="button" disabled={busy} className={dangerButton} onClick={() => confirmThen("Disconnect AI support? The key is removed and the chat stops answering.", "Disconnect", () => run({ action: "ai-remove" }, "Disconnected."))}>Disconnect</button>}
      </form>
      {note && <p className="mt-3 text-sm font-semibold text-ink" role="status" data-testid="ai-note">{note}</p>}
    </Card>
  );
}
