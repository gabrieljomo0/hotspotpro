"use client";

// Super admin -> Message setup. The platform's bulk SMS account (Arkesel and others), its WhatsApp and email accounts,
// the form with every automatic message (MessagesForm), and SMS sold to businesses.

import { confirmThen } from "@/components/dashboard/shared/askConfirm";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { CheckCircle2, ExternalLink, RefreshCw } from "lucide-react";

import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { PasswordInput } from "@/components/shared/PasswordInput";
import { CONNECTIONS, type Connections } from "../connections";
import { Toggle } from "../Toggle";
import { MessagesForm } from "./MessagesForm";
import { SellSmsCard } from "./SellSmsCard";
import { useAction } from "./useAction";
import { WhatsAppCard } from "./WhatsAppCard";
import { Badge, Card, Loading, PageInfo, api, dangerButton, inputClass, primaryButton, quietButton, useApi } from "../ui";

const GATEWAYS: Record<string, { name: string; key: string; user?: string; where: string }> = {
  arkesel: { name: "Arkesel", key: "API key", where: "Sign in at sms.arkesel.com and open SMS API in the menu. Copy the main API key." },
  hubtel: { name: "Hubtel", key: "Client secret", user: "Client ID", where: "Copy the Client ID and Client secret from the API settings of your Hubtel account." },
  africastalking: { name: "Africa's Talking", key: "API key", user: "Username", where: "Copy the username and API key from the settings of your Africa's Talking app." },
  bulkclix: { name: "BulkClix (Ghana)", key: "API key", where: "Sign in to BulkClix and copy your API key. Under Sender IDs, copy the long ID of an approved sender too: it goes in the Sender ID box." },
  bulksmsnigeria: { name: "BulkSMS Nigeria", key: "API token", where: "Sign in at bulksmsnigeria.com and copy the API token from your account." },
  intouch: { name: "InTouch (Rwanda)", key: "Password", user: "Username", where: "Use the username and password of your InTouch SMS account." },
  keccel: { name: "Keccel (DR Congo)", key: "Token", where: "Copy the API token of your Keccel account." },
  ugsms: { name: "UGSMS (Uganda)", key: "API key", where: "Sign in at ugsms.com and copy the API key." },
  pandora: { name: "Pandora SMS (Uganda)", key: "Password", user: "Username", where: "Use the username and password of your Pandora SMS account. It texts MTN and Airtel numbers in Uganda." },
  julysms: { name: "JulySMS (Uganda)", key: "Client secret", user: "Client ID", where: "Sign in at julysms.com and copy the Client ID and Client secret. JulySMS chooses the sender name itself." },
};
const label = "block text-xs font-semibold text-ink-2";

/** How many SMS are left at Arkesel, and the way to buy more. Looked up again when the person comes back from paying there. */
function SmsCredit() {
  const [left, setLeft] = useState("");
  const [problem, setProblem] = useState("");
  const look = useCallback(async () => {
    try {
      const r = await api<{ sms: string }>(CONNECTIONS, { method: "POST", body: JSON.stringify({ action: "sms-balance" }) });
      setLeft(r.sms);
      setProblem("");
    } catch (e) {
      setProblem((e as Error).message);
    }
  }, []);
  useEffect(() => {
    const first = setTimeout(() => void look(), 0);
    const back = () => { if (document.visibilityState === "visible") void look(); };
    document.addEventListener("visibilitychange", back);
    return () => { clearTimeout(first); document.removeEventListener("visibilitychange", back); };
  }, [look]);
  const low = left !== "" && Number(left.replace(/,/g, "")) < 50;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl bg-soft px-4 py-3" data-testid="sms-credit">
      <p className="min-w-0 flex-1 text-sm text-ink-2">
        {problem || <><b className="text-2xl text-ink" data-testid="sms-left">{left || "…"}</b> SMS left on Arkesel{low && <b className="text-red-700"> · almost finished, buy more</b>}</>}
      </p>
      <button type="button" aria-label="Check the balance again" title="Check again" onClick={() => void look()} className={`${quietButton} px-2.5!`}><RefreshCw size={15} /></button>
      <Link href="/super-admin/messages" className={quietButton}>Write to people</Link>
      <a href="https://sms.arkesel.com/" target="_blank" rel="noreferrer" className={`inline-flex items-center gap-1.5 ${primaryButton}`} data-testid="sms-buy"><ExternalLink size={14} /> Buy more SMS</a>
      <InfoTip label="How to buy more SMS">It opens your Arkesel account. Sign in, choose Bulk SMS, then open Recharge and buy an SMS plan with Mobile Money or a card. You pay Arkesel there. Come back to this page and the new number shows by itself.</InfoTip>
    </div>
  );
}

function SmsCard({ data, reload }: { data: Connections; reload: () => Promise<void> }) {
  const { sms } = data;
  const [gateway, setGateway] = useState(sms.gateway || "arkesel");
  const [key, setKey] = useState("");
  const [username, setUsername] = useState(sms.saved[gateway]?.username ?? "");
  const [senderId, setSenderId] = useState(sms.senderId);
  const [enabled, setEnabled] = useState(sms.gateway ? sms.enabled : true);
  const [to, setTo] = useState("");
  const { busy, note, run } = useAction(reload);
  const g = GATEWAYS[gateway], uuid = gateway === "bulkclix";
  const last4 = sms.saved[gateway]?.last4 ?? "";
  const working = sms.enabled && !!sms.saved[sms.gateway]?.last4;

  async function save(e: FormEvent) {
    e.preventDefault();
    if (await run({ action: "sms", gateway, key, username, senderId, enabled }, enabled ? "Saved. Texts go through this account." : "Saved. Texts are off.")) setKey("");
  }

  return (
    <Card title="SMS account" action={<Badge tone={working ? "green" : "amber"}>{working ? `Sending with ${GATEWAYS[sms.gateway]?.name}` : "Off"}</Badge>}>
      {!working && last4 && gateway === sms.gateway && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900" data-testid="sms-off">
          <span className="min-w-0 flex-1"><b>Texts are switched off.</b> Your {g.name} account is saved, but nobody gets any text until you switch it on.</span>
          <button type="button" disabled={busy} className={primaryButton} data-testid="sms-switch-on" onClick={() => void run({ action: "sms", gateway, key: "", username, senderId, enabled: true }, "On. Send yourself a test now.").then((ok) => { if (ok) setEnabled(true); })}>Switch on</button>
        </div>
      )}
      {last4 && gateway === "arkesel" && sms.gateway === "arkesel" && <SmsCredit />}
      <form onSubmit={save} className="space-y-4">
        <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className={label}>
            SMS company
            <select
              value={gateway}
              onChange={(e) => { setGateway(e.target.value); setKey(""); setUsername(sms.saved[e.target.value]?.username ?? ""); if ((e.target.value === "bulkclix") !== uuid) setSenderId(e.target.value === sms.gateway ? sms.senderId : ""); }}
              className={`${inputClass} mt-1`}
              data-testid="sms-company"
            >
              {Object.entries(GATEWAYS).map(([id, x]) => <option key={id} value={id}>{x.name}</option>)}
            </select>
          </label>
          {g.user && (
            <label className={label}>
              {g.user}
              <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="off" className={`${inputClass} mt-1`} />
            </label>
          )}
          <label className={label}>
            <span className="mb-1 flex items-center gap-1">{g.key}<InfoTip label="Where to find the key">{g.where} Paste it only here, never in a chat or message.</InfoTip></span>
            <PasswordInput value={key} onChange={(e) => setKey(e.target.value)} autoComplete="new-password" placeholder={last4 ? `Saved, ending ${last4}` : "Paste it here"} className={inputClass} data-testid="sms-key" />
          </label>
          <label className={label}>
            <span className="mb-1 flex items-center gap-1">
              {uuid ? "Sender ID" : "Sender name"}
              <InfoTip label="About the sender name">{uuid ? "BulkClix wants the long ID of a sender it approved, not the name. Copy it from Sender IDs on BulkClix." : "What people see as the sender, up to 11 letters. Register the name with your SMS company first, or texts can be refused. Empty means HotspotPro."}</InfoTip>
            </span>
            <input value={senderId} maxLength={uuid ? 40 : 11} onChange={(e) => setSenderId(e.target.value)} placeholder={uuid ? "Paste the ID" : "HotspotPro"} className={inputClass} data-testid="sms-sender" />
          </label>
        </div>
        {last4 && (
          <p className="flex items-center gap-1.5 text-xs text-ink-2" data-testid="key-saved">
            <CheckCircle2 size={14} className="shrink-0 text-emerald-700" /> <span>Your {g.key} is saved and ends in <b>{last4}</b>. It stays hidden, so the box looks empty. Paste a new one only to change it.</span>
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-2 text-sm text-ink-2"><Toggle on={enabled} onChange={setEnabled} label="Send texts" testId="sms-on" /> Send texts</span>
          <button type="submit" disabled={busy} className={primaryButton} data-testid="sms-save">{busy ? "Working…" : "Save"}</button>
          {working && (
            <span className="flex items-center gap-2 md:ml-auto">
              <input value={to} onChange={(e) => setTo(e.target.value)} inputMode="tel" placeholder="Your phone number" aria-label="Phone number for the test" className={`${inputClass} max-w-44`} />
              <button type="button" disabled={busy || to.replace(/\D/g, "").length < 9} className={quietButton} onClick={() => void run({ action: "sms-test", to }, "Test sent. Check the phone.")}>Send test</button>
            </span>
          )}
        </div>
      </form>
      {note && <p className="mt-3 text-sm font-semibold text-ink" role="status" data-testid="sms-note">{note}</p>}
    </Card>
  );
}

function EmailCard({ data, reload }: { data: Connections; reload: () => Promise<void> }) {
  const { email } = data;
  const [from, setFrom] = useState(email.from);
  const [apiKey, setApiKey] = useState("");
  const { busy, note, run } = useAction(reload);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (await run({ action: "email", from, apiKey }, "Saved. Send yourself a test to be sure.")) setApiKey("");
  }

  return (
    <Card title="Email account" action={<Badge tone={email.connected ? "green" : "amber"}>{email.connected ? "Connected" : "Not connected"}</Badge>}>
      <form onSubmit={save} className="grid items-end gap-3 md:grid-cols-[1fr_1fr_auto]">
        <label className={label}>
          <span className="mb-1 flex items-center gap-1">
            Resend API key
            <InfoTip label="About Resend">Emails go through Resend (resend.com). Create an account, add your own domain there, then create an API key. Welcome emails, password resets and sign-up alerts all use it.</InfoTip>
          </span>
          <PasswordInput value={apiKey} onChange={(e) => setApiKey(e.target.value)} autoComplete="new-password" placeholder={email.last4 ? `Saved, ending ${email.last4}` : email.source === "server" ? "Set on the server" : "re_…"} className={inputClass} data-testid="email-key" />
        </label>
        <label className={label}>
          <span className="mb-1 block">Emails come from</span>
          <input value={from} onChange={(e) => setFrom(e.target.value)} placeholder="HotspotPro <hello@yourdomain.com>" className={inputClass} data-testid="email-from" />
        </label>
        <button type="submit" disabled={busy || !from.trim()} className={primaryButton} data-testid="email-save">{busy ? "Working…" : "Save"}</button>
      </form>
      {email.connected && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" disabled={busy} className={quietButton} onClick={() => void run<{ to: string }>({ action: "email-test" }, (r) => `Test sent to ${r.to}.`)}>Email me a test</button>
          {email.source === "saved" && (
            <button type="button" disabled={busy} className={dangerButton} onClick={() => confirmThen("Disconnect the email account? Password reset emails stop too.", "Disconnect", () => run({ action: "email-remove" }, "Disconnected."))}>Disconnect</button>
          )}
        </div>
      )}
      {note && <p className="mt-3 text-sm font-semibold text-ink" role="status" data-testid="email-note">{note}</p>}
    </Card>
  );
}

export default function MessageSetupPage() {
  const { data, error, reload } = useApi<Connections>(CONNECTIONS, 0);
  if (!data) return <Loading error={error} />;
  return (
    <>
      <PageInfo>Connect the accounts your messages go out through, and write the messages that go out by themselves. Each business writes its own messages to its customers and agents in its own settings. To write to people yourself, use Send messages.</PageInfo>
      <SmsCard data={data} reload={reload} />
      <WhatsAppCard data={data} reload={reload} />
      <EmailCard data={data} reload={reload} />
      <MessagesForm data={data} reload={reload} />
      <SellSmsCard data={data} reload={reload} />
    </>
  );
}
