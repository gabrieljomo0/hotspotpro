"use client";

// Super admin -> Message setup. The platform's bulk SMS account (Arkesel and others), its WhatsApp and email accounts,
// what a new owner, agent, installer, learner or shop customer is sent, texts to online buyers, and SMS sold to businesses.

import { confirmThen } from "@/components/dashboard/shared/askConfirm";
import Link from "next/link";
import { useState, type FormEvent } from "react";

import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { PasswordInput } from "@/components/shared/PasswordInput";
import { CONNECTIONS, type Connections, type Kind, type Welcome } from "../connections";
import { Toggle } from "../Toggle";
import { SellSmsCard } from "./SellSmsCard";
import { useAction } from "./useAction";
import { WhatsAppCard } from "./WhatsAppCard";
import { Badge, Card, Loading, PageInfo, dangerButton, inputClass, primaryButton, quietButton, useApi } from "../ui";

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
const WHO: Record<Kind, string> = { owner: "New business owners", agent: "New agents", installer: "New installers", applicant: "People who apply as an installer", learner: "New learners", customer: "New shop customers" };
const label = "block text-xs font-semibold text-ink-2";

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
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-2 text-sm text-ink-2"><Toggle on={enabled} onChange={setEnabled} label="Send texts" testId="sms-on" /> Send texts</span>
          <button type="submit" disabled={busy} className={primaryButton} data-testid="sms-save">{busy ? "Working…" : "Save"}</button>
          {working && sms.gateway === "arkesel" && (
            <button type="button" disabled={busy} className={quietButton} onClick={() => void run<{ sms: string }>({ action: "sms-balance" }, (r) => `${r.sms} SMS left on Arkesel.`)}>Check balance</button>
          )}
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

function WelcomeBox({ kind, data, reload }: { kind: Kind; data: Connections; reload: () => Promise<void> }) {
  const saved = data.welcome[kind];
  const [w, setW] = useState<Welcome>(saved);
  const { busy, note, run } = useAction(reload);
  const changed = w.sms !== saved.sms || w.email !== saved.email || w.text !== saved.text;
  const smsReady = data.sms.enabled && !!data.sms.saved[data.sms.gateway]?.last4;
  const waiting = [w.sms && !smsReady && "SMS", w.email && !data.email.connected && "email"].filter(Boolean).join(" and ");
  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid={`welcome-${kind}`}>
      <p className="text-sm font-bold text-ink">{WHO[kind]}</p>
      <textarea value={w.text} maxLength={300} rows={4} onChange={(e) => setW({ ...w, text: e.target.value })} aria-label={`Message for ${WHO[kind].toLowerCase()}`} className={inputClass} />
      <div className="flex flex-wrap items-center gap-4 text-sm text-ink-2">
        <span className="inline-flex items-center gap-2"><Toggle on={w.sms} onChange={(sms) => setW({ ...w, sms })} label={`SMS to ${WHO[kind].toLowerCase()}`} /> SMS</span>
        <span className="inline-flex items-center gap-2"><Toggle on={w.email} onChange={(email) => setW({ ...w, email })} label={`Email to ${WHO[kind].toLowerCase()}`} /> Email</span>
        <button type="button" disabled={busy || !changed} className={`ml-auto ${primaryButton}`} onClick={() => void run({ action: "welcome", kind, ...w }, "Saved.")}>Save</button>
      </div>
      <p className="text-xs text-muted">
        {data.groups[kind] === null ? null : data.groups[kind] ? "The WhatsApp group link is added." : <>No WhatsApp group link. <Link href="/super-admin/settings" className="font-semibold underline">Add one</Link>.</>}
        {waiting && ` Waiting for the ${waiting} account above.`}
        {w.text !== data.welcomeDefaults[kind] && <button type="button" className="ml-2 font-semibold underline" onClick={() => setW({ ...w, text: data.welcomeDefaults[kind] })}>Use the first wording</button>}
      </p>
      {note && <p className="text-sm font-semibold text-ink" role="status">{note}</p>}
    </div>
  );
}

/** The super admin's own words for something that is off. */
function WordsBox({ kind, data, reload }: { kind: "router" | "ap"; data: Connections; reload: () => Promise<void> }) {
  const saved = data.ownerTexts.words[kind], first = data.ownerTexts.words.first[kind];
  const [text, setText] = useState(saved);
  const { busy, note, run } = useAction(reload);
  const what = kind === "ap" ? "an access point is off" : "a router is off";
  return (
    <div className="min-w-0" data-testid={`words-${kind}`}>
      <p className="mb-2 flex items-center gap-1.5 text-sm font-bold text-ink">
        Words when {what}
        <InfoTip label={`Words when ${what}`}>{"{name}"} becomes the name of the {kind === "ap" ? "access point and {router} the router it is on" : "router and {time} when it was last heard"}.</InfoTip>
      </p>
      <textarea value={text} maxLength={200} rows={3} onChange={(e) => setText(e.target.value)} aria-label={`Message when ${what}`} className={inputClass} />
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <button type="button" disabled={busy || text.trim() === saved} className={primaryButton} onClick={() => void run({ action: "alert-words", kind, text }, "Saved.")}>Save</button>
        {text !== first && <button type="button" className="text-xs font-semibold text-muted underline" onClick={() => setText(first)}>Use the first wording</button>}
        {note && <span className="text-sm font-semibold text-ink" role="status">{note}</span>}
      </div>
    </div>
  );
}

function OwnersCard({ data, reload }: { data: Connections; reload: () => Promise<void> }) {
  const { busy, note, run } = useAction(reload);
  return (
    <Card
      title="Sent to business owners"
      action={
        <InfoTip label="Who gets these and who pays">
          The owner of the business is texted when one of these happens. If the business has its own SMS company switched on, that one is used. If not, it goes from your account, at most{" "}
          {data.ownerTexts.daily} of each kind a day for one business. Switched off here, only businesses with their own SMS company or bought SMS get it. Every owner can also switch each
          one off for themself.
        </InfoTip>
      }
    >
      <div className="grid gap-x-10 md:grid-cols-2 xl:grid-cols-3" data-testid="owner-texts">
        {data.ownerTexts.texts.map((t) => (
          <div key={t.key} className="flex items-center justify-between gap-3 border-b border-line-soft py-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink">{t.label}</p>
              <p className="text-xs text-muted">{t.about}</p>
            </div>
            <Toggle on={t.on} onChange={(on) => !busy && void run({ action: "owner-text", key: t.key, on }, on ? `On: ${t.label.toLowerCase()}.` : `Off: ${t.label.toLowerCase()}.`)} label={t.label} testId={`owner-text-${t.key}`} />
          </div>
        ))}
      </div>
      {note && <p className="mt-3 text-sm font-semibold text-ink" role="status">{note}</p>}
      <div className="mt-5 grid gap-6 md:grid-cols-2">
        <WordsBox kind="router" data={data} reload={reload} />
        <WordsBox kind="ap" data={data} reload={reload} />
      </div>
    </Card>
  );
}

function BuyersCard({ data, reload }: { data: Connections; reload: () => Promise<void> }) {
  const { busy, note, run } = useAction(reload);
  const smsReady = data.sms.enabled && !!data.sms.saved[data.sms.gateway]?.last4;
  return (
    <Card title="Sent when a voucher is bought online">
      <div className="flex flex-wrap items-center gap-3 text-sm text-ink-2">
        <Toggle on={data.textBuyers} onChange={(on) => !busy && void run({ action: "text-buyers", on }, on ? "On. Buyers get their code from your account." : "Off. Buyers only get a text from a business that has its own SMS.")} label="Send the voucher code to online buyers" testId="text-buyers" />
        <span className="font-semibold text-ink">Send the voucher code to online buyers</span>
        <InfoTip label="Who pays for these texts">
          When someone buys a voucher online, the code goes to their phone. If the business has its own SMS company switched on, that one is used. If not, the code goes from your account. A business can write its own words and ask for its own sender name: those come to Requests.
          Every other text a business sends its customers needs its own SMS company, or SMS it bought from you.
        </InfoTip>
        {data.textBuyers && !smsReady && <span className="text-xs text-muted">Waiting for the SMS account above.</span>}
      </div>
      {note && <p className="mt-3 text-sm font-semibold text-ink" role="status">{note}</p>}
    </Card>
  );
}

export default function MessageSetupPage() {
  const { data, error, reload } = useApi<Connections>(CONNECTIONS, 0);
  if (!data) return <Loading error={error} />;
  return (
    <>
      <PageInfo>Connect the accounts your messages go out through, and choose what new people are sent by themselves. To write to people yourself, use Send messages.</PageInfo>
      <SmsCard data={data} reload={reload} />
      <WhatsAppCard data={data} reload={reload} />
      <EmailCard data={data} reload={reload} />
      <BuyersCard data={data} reload={reload} />
      <OwnersCard data={data} reload={reload} />
      <Card
        title="Sent when an account is created"
        action={
          <InfoTip label="How the welcome message works">
            Each person gets it once. {"{name}"} becomes their first name and {"{business}"} the business name. With SMS off, the WhatsApp group link still goes by text on its
            own if you saved one. Once WhatsApp is connected above, the same people get your WhatsApp message too.
          </InfoTip>
        }
      >
        <div className="grid gap-6 lg:grid-cols-3">
          {(Object.keys(WHO) as Kind[]).map((k) => <WelcomeBox key={k} kind={k} data={data} reload={reload} />)}
        </div>
      </Card>
      <SellSmsCard data={data} reload={reload} />
    </>
  );
}
