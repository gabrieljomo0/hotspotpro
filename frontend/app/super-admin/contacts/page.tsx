"use client";

// Super admin -> Contacts. Name, number and email of everyone with an account (business owners, agents,
// installers), only for copying out or downloading: nothing else happens on this page except texting the
// WhatsApp group link to people who have not had it yet. New accounts get that text by themselves.

import Link from "next/link";
import { useMemo, useState } from "react";
import { Check, Copy, Download, MessageCircle } from "lucide-react";

import { PeriodPicker, newPeriod, selBounds, within, type PeriodSel } from "@/components/dashboard/routers/detail/PeriodPicker";
import { dayText } from "@/lib/dates";
import { ListBar } from "../ListBar";
import { Badge, Card, Loading, PageInfo, Table, Td, api, downloadPdf, intlDigits, primaryButton, quietButton, useApi } from "../ui";

type Kind = "owner" | "agent" | "installer";
type Contact = { id: string; kind: Kind; name: string; phone: string; email: string; business: string; tenantId: string; joinedAt: string | null; invitedAt: string | null };
type Data = { contacts: Contact[]; groups: Record<Kind, boolean> };

const KIND: Record<Kind, { one: string; many: string }> = {
  owner: { one: "Business owner", many: "Business owners" },
  agent: { one: "Agent", many: "Agents" },
  installer: { one: "Installer", many: "Installers" },
};
const KINDS = Object.keys(KIND) as Kind[];
const unique = (list: string[]) => [...new Set(list.filter(Boolean))];
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function save(text: string, type: string, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const smallButton = "inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-sm font-semibold text-ink-2 hover:bg-soft disabled:opacity-50";
const oneLine = (v: string) => v.replace(/\s+/g, " ").trim();

const table = (rows: Contact[]) => [
  ["Name", "Phone", "Email", "Type", "Business", "Joined"],
  ...rows.map((c) => [c.name, c.phone, c.email, KIND[c.kind].one, c.business, c.joinedAt ? dayText(c.joinedAt) : ""]),
];

/** A contacts file phones can open: every person is saved into the phone book in one go. */
function phoneBook(rows: Contact[]) {
  const esc = (v: string) => oneLine(v).replace(/([\\,;])/g, "\\$1");
  const seen = new Set<string>();
  return rows
    .filter((c) => c.phone && !seen.has(c.phone) && seen.add(c.phone))
    .map((c) => {
      const name = esc(c.name || c.business || c.phone);
      return ["BEGIN:VCARD", "VERSION:3.0", `N:;${name};;;`, `FN:${name}`, `ORG:${esc(c.business)}`, `TEL;TYPE=CELL:${c.phone}`, ...(c.email ? [`EMAIL:${esc(c.email)}`] : []), `NOTE:HotspotPro ${KIND[c.kind].one.toLowerCase()}`, "END:VCARD"].join("\r\n");
    })
    .join("\r\n");
}

export default function ContactsPage() {
  const { data, error, reload } = useApi<Data>("/api/super/contact-book", 60000);
  const [kind, setKind] = useState<Kind | "all">("all");
  const [period, setPeriod] = useState<PeriodSel>(() => newPeriod("all"));
  const [nowMs] = useState(() => Date.now());
  const [query, setQuery] = useState("");
  const [note, setNote] = useState("");
  const [copied, setCopied] = useState("");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const { start, end } = selBounds(period, nowMs, 0);
    return (data?.contacts ?? []).filter(
      (c) => (kind === "all" || c.kind === kind) && (period.id === "all" || (!!c.joinedAt && within(Date.parse(c.joinedAt), start, end, false))) && (!q || `${c.name} ${c.phone} ${c.email} ${c.business}`.toLowerCase().includes(q)),
    );
  }, [data, kind, period, nowMs, query]);

  if (!data) return <Loading error={error} />;

  const phones = unique(rows.map((c) => c.phone));
  const emails = unique(rows.map((c) => c.email));
  const waiting = rows.filter((c) => c.phone && !c.invitedAt && data.groups[c.kind]);
  const waitingNumbers = unique(waiting.map((c) => c.phone)).length;
  const noLink = KINDS.filter((k) => !data.groups[k]);
  const file = `hotspotpro-${kind === "all" ? "contacts" : KIND[kind].many.toLowerCase().replace(/ /g, "-")}`;

  async function copy(what: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setNote("");
      setTimeout(() => setCopied((c) => (c === what ? "" : c)), 2000);
    } catch {
      setNote("Your browser did not allow copying. Use Download instead.");
    }
  }
  async function invite() {
    setBusy(true);
    try {
      const r = await api<{ sent: number; failed: number }>("/api/super/contact-book", { method: "POST", body: JSON.stringify({ ids: waiting.map((c) => c.id) }) });
      setNote(`Invitation sent to ${r.sent}.${r.failed ? ` ${r.failed} failed: check your SMS settings.` : ""}`);
      await reload();
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Could not send.");
    }
    setAsking(false);
    setBusy(false);
  }

  const copyButton = (what: string, label: string, count: number, text: () => string) => (
    <button type="button" data-testid={`copy-${what}`} disabled={!count} onClick={() => void copy(what, text())} className={smallButton}>
      {copied === what ? <Check size={14} /> : <Copy size={14} />} {copied === what ? "Copied" : label}
    </button>
  );

  return (
    <>
      <PageInfo>
        Everyone with an account: business owners, agents and installers. Copy and Download use the people shown below, so choose a type, dates or search first. Numbers include the
        country code and repeated numbers are copied once. &quot;Phone contacts&quot; is a file you open on your phone to save everyone at once, then pick them in WhatsApp. People
        who only bought WiFi are under Send messages. New accounts are texted their WhatsApp group link automatically once its link is in Settings.
      </PageInfo>

      <ListBar
        query={query} onQuery={(v) => { setQuery(v); setAsking(false); }} placeholder="Search by name, number, email or business"
        testId="kind" value={kind} onPick={(k) => { setKind(k); setAsking(false); }}
        pills={(["all", ...KINDS] as const).map((k) => ({ id: k, label: k === "all" ? "Everyone" : KIND[k].many, count: k === "all" ? data.contacts.length : data.contacts.filter((c) => c.kind === k).length }))}
      >
        <span className="text-xs font-semibold text-muted">Joined</span>
        <PeriodPicker value={period} onChange={(v) => { setPeriod(v); setAsking(false); }} nowMs={nowMs} testId="joined-period" />
      </ListBar>

      {(noLink.length > 0 || note) && (
        <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-2">
          {noLink.length > 0 && (
            <span>
              No WhatsApp group link yet for {noLink.map((k) => KIND[k].many.toLowerCase()).join(", ")}. <Link href="/super-admin/settings" className="font-semibold underline">Add it in Settings</Link>
            </span>
          )}
          {note && <span role="status" className="font-semibold text-ink">{note}</span>}
        </div>
      )}

      <Card
        flush
        title={plural(rows.length, "contact")}
        action={(
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2" data-testid="contact-actions">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-muted">Copy</span>
              {copyButton("phones", plural(phones.length, "number"), phones.length, () => phones.join("\n"))}
              {copyButton("emails", plural(emails.length, "email"), emails.length, () => emails.join(", "))}
              {copyButton("all", "Everything", rows.length, () => rows.map((c) => [c.name, c.phone, c.email].map(oneLine).join("\t")).join("\n"))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-muted">Download</span>
              <button type="button" data-testid="download-pdf" disabled={!rows.length} onClick={() => downloadPdf(kind === "all" ? "Contacts" : KIND[kind].many, table(rows), file)} className={smallButton}>
                <Download size={14} /> PDF
              </button>
              <button type="button" data-testid="download-vcf" disabled={!phones.length} onClick={() => save(phoneBook(rows), "text/vcard", `${file}.vcf`)} className={smallButton}>
                <Download size={14} /> Phone contacts
              </button>
            </div>
            {waitingNumbers > 0 && (
              <button type="button" data-testid="invite-waiting" onClick={() => { setAsking(true); setNote(""); }} className={smallButton}>
                <MessageCircle size={14} /> Invite {waitingNumbers} to the group
              </button>
            )}
          </div>
        )}
      >
        {asking && (
          <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3 text-sm md:px-5">
            <span className="font-semibold text-ink">Text the WhatsApp group link to {plural(waitingNumbers, "person").replace("persons", "people")} who have not had it?</span>
            <button type="button" data-testid="invite-confirm" disabled={busy} onClick={() => void invite()} className={primaryButton}>{busy ? "Sending…" : "Send"}</button>
            <button type="button" disabled={busy} onClick={() => setAsking(false)} className={quietButton}>Cancel</button>
          </div>
        )}
        <Table head={["Name", "Number", "Type", "Business", "Joined", "Group invitation", ""]} empty={rows.length ? undefined : "No one matches."}>
          {rows.map((c) => (
            <tr key={c.id}>
              <Td>
                <span className="block font-semibold text-ink">{c.name || "—"}</span>
                {c.email && <span className="block text-xs [overflow-wrap:anywhere]">{c.email}</span>}
              </Td>
              <Td className="whitespace-nowrap font-mono">{c.phone || "—"}</Td>
              <Td><Badge tone={c.kind === "owner" ? "green" : c.kind === "agent" ? "blue" : "grey"}>{KIND[c.kind].one}</Badge></Td>
              <Td>{c.tenantId ? <Link href={`/super-admin/businesses/${c.tenantId}`} className="hover:text-ink">{c.business || "—"}</Link> : c.business || "—"}</Td>
              <Td className="whitespace-nowrap">{dayText(c.joinedAt)}</Td>
              <Td className="whitespace-nowrap">{c.invitedAt ? `Sent ${dayText(c.invitedAt)}` : "Not sent"}</Td>
              <Td>
                {c.phone && (
                  <a href={`https://wa.me/${intlDigits(c.phone)}`} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${c.name || c.phone}`} className="inline-flex rounded-md border border-line p-1.5 text-ink-2 hover:bg-soft">
                    <MessageCircle size={14} />
                  </a>
                )}
              </Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
