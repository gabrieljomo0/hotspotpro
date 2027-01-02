"use client";

// Every message the system sends by itself to account owners and other new people, in one form: what it is for, on or
// off, and the words. One button saves all changes; "Send to me" texts one of them to the number typed above.

import Link from "next/link";
import { useState } from "react";

import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { smsParts } from "@/lib/smsParts";
import type { Connections, Kind } from "../connections";
import { ListBar } from "../ListBar";
import { Toggle } from "../Toggle";
import { Card, inputClass, primaryButton, quietButton } from "../ui";
import { useAction } from "./useAction";

const WELCOME: Record<Kind, string> = {
  owner: "New business owner", applicant: "Asks for installer access", installer: "New installer", agent: "New agent", learner: "New learner", customer: "New shop customer",
};
const LINK_ROOM = " Join our installers' WhatsApp group: https://chat.whatsapp.com/".padEnd(88, "x");
const GROUPS = [["new", "New accounts"], ["routers", "Routers and access points"], ["sales", "Vouchers and customers"], ["account", "Account and payments"]] as const;
type Group = (typeof GROUPS)[number][0];
const GROUP_OF: Record<string, Group> = { routers: "routers", aps: "routers", routerAdded: "routers", subscription: "account", senderName: "account", installer: "account", password: "account" };

/** Two messages behind one switch: the second gets its own name. */
const BACK: Record<string, string> = { routerBack: "A router is back", apBack: "An access point is back" };

type Row = { key: string; group: Group; title: string; about: string; text: string; first: string; fields: string[]; on: boolean; flip: (on: boolean) => Record<string, unknown>; email?: { on: boolean; flip: (on: boolean) => Record<string, unknown> }; kind?: Kind };

function rowsOf(data: Connections): Row[] {
  const welcome = (Object.keys(WELCOME) as Kind[]).map((kind): Row => {
    const w = data.welcome[kind];
    return {
      key: `welcome:${kind}`, group: "new", title: WELCOME[kind], about: "Once, when the account is made", text: w.text, first: data.welcomeDefaults[kind], fields: ["name", "business"], kind,
      on: w.sms, flip: (sms) => ({ action: "welcome", kind, ...w, sms }), email: { on: w.email, flip: (email) => ({ action: "welcome", kind, ...w, email }) },
    };
  });
  const texts = data.ownerTexts.words.map((w): Row => {
    const t = data.ownerTexts.texts.find((x) => x.key === w.of);
    return {
      key: w.key, group: GROUP_OF[w.of] ?? "sales", title: BACK[w.key] ?? t?.label ?? "Somebody buys a voucher online", about: (BACK[w.key] ? "Same switch as when it goes off" : w.when) || t?.about || "To the buyer, unless the business wrote its own words", text: w.text, first: w.first, fields: w.fields,
      on: t ? t.on : data.textBuyers, flip: (on) => (t ? { action: "owner-text", key: t.key, on } : { action: "text-buyers", on }),
    };
  });
  return [...welcome, ...texts];
}

export function MessagesForm({ data, reload }: { data: Connections; reload: () => Promise<void> }) {
  const [group, setGroup] = useState<Group>("new");
  /** What was typed and is not saved yet. */
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [to, setTo] = useState("");
  const { busy, note, run } = useAction(reload);
  const rows = rowsOf(data);
  const changed = Object.fromEntries(rows.flatMap((r) => (typed[r.key] !== undefined && typed[r.key].trim() !== r.text ? [[r.key, typed[r.key]]] : [])));
  const count = Object.keys(changed).length;
  const smsReady = data.sms.enabled && !!data.sms.saved[data.sms.gateway]?.last4;
  const phoneOk = to.replace(/\D/g, "").length >= 9;

  return (
    <Card
      bar
      title="Automatic messages"
      action={
        <InfoTip label="How these messages work">
          They go out by themselves, to each person when it happens. Words in {"{ }"} are filled in for each person. A text to a business owner goes from the business&apos;s own SMS company if it has one, else from your
          account, at most {data.ownerTexts.daily} of each kind a day for one business. Every owner can switch off those about their business for themself. Messages with a link or code to sign in or choose a password cannot be changed.
        </InfoTip>
      }
    >
      <ListBar value={group} onPick={setGroup} testId="messages" pills={GROUPS.map(([id, label]) => ({ id, label, count: rows.filter((r) => r.group === id).length }))} />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <input value={to} onChange={(e) => setTo(e.target.value)} inputMode="tel" placeholder="Your phone number" aria-label="Your phone number, to try a message" className={`${inputClass} max-w-52`} data-testid="try-number" />
        <span className="text-xs text-muted">{smsReady ? "Type your number, then press Send to me under a message to try it. It uses your SMS credit." : "The SMS account above is off: nobody gets these yet."}</span>
      </div>
      <div className="grid gap-x-8 gap-y-7 lg:grid-cols-2" data-testid="messages-form">
        {rows.filter((r) => r.group === group).map((r) => {
          const text = typed[r.key] ?? r.text, link = r.kind ? data.groups[r.kind] : null;
          // The group link goes in the same text and takes room too.
          const { parts } = smsParts(link ? text + LINK_ROOM : text);
          return (
            <div key={r.key} className="min-w-0" data-testid={`message-${r.key}`}>
              <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1">
                <p className="min-w-0 flex-1 text-sm font-bold text-ink">{r.title}<span className="block text-xs font-normal text-muted">{r.about}</span></p>
                <span className="inline-flex items-center gap-2 text-xs text-ink-2"><Toggle on={r.on} onChange={(on) => !busy && void run(r.flip(on), on ? "On." : "Off.")} label={`SMS: ${r.title}, ${r.about}`} testId={`on-${r.key}`} /> SMS</span>
                {r.email && <span className="inline-flex items-center gap-2 text-xs text-ink-2"><Toggle on={r.email.on} onChange={(on) => !busy && void run(r.email!.flip(on), on ? "Email on." : "Email off.")} label={`Email: ${r.title}`} /> Email</span>}
              </div>
              <textarea value={text} maxLength={300} rows={3} onChange={(e) => setTyped({ ...typed, [r.key]: e.target.value })} aria-label={`Message: ${r.title}, ${r.about}`} className={inputClass} />
              <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                <span>{parts} SMS each</span>
                {r.fields.length > 0 && <span>{r.fields.map((f) => `{${f}}`).join(" ")}</span>}
                {link === true && <span>The WhatsApp group link is added</span>}
                {link === false && <span>No WhatsApp group link. <Link href="/super-admin/settings" className="font-semibold underline">Add one</Link></span>}
                {text !== r.first && <button type="button" className="font-semibold underline" onClick={() => setTyped({ ...typed, [r.key]: r.first })}>Use the first wording</button>}
                <button type="button" disabled={busy || !smsReady || !phoneOk || text.trim().length < 5} className={`ml-auto ${quietButton} py-1.5!`} onClick={() => void run({ action: "sms-test", to, message: r.key, text }, "Sent. Check your phone.")} data-testid={`try-${r.key}`}>Send to me</button>
              </div>
            </div>
          );
        })}
      </div>
      <div className="sticky bottom-0 mt-6 flex flex-wrap items-center gap-3 border-t border-line-soft bg-surface py-3">
        <button type="button" disabled={busy || !count} className={primaryButton} onClick={() => void run({ action: "messages", texts: changed }, "Saved. These words are used from now on.").then((ok) => { if (ok) setTyped({}); })} data-testid="messages-save">{busy ? "Working…" : count ? `Save ${count} change${count === 1 ? "" : "s"}` : "Save"}</button>
        {note && <p className="text-sm font-semibold text-ink" role="status" data-testid="messages-note">{note}</p>}
      </div>
    </Card>
  );
}
