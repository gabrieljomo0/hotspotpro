"use client";

// Super admin -> Contacts. Name, number and email of everyone with an account (business owners, agents,
// installers), only for copying out or downloading: nothing else happens on this page except texting the
// WhatsApp group link to people who have not had it yet. New accounts get that text by themselves.

import Link from "next/link";
import { useMemo, useState } from "react";
import { Check, Copy, Download, MessageCircle, Search } from "lucide-react";

import { dayText } from "@/lib/dates";
import { Badge, Card, Loading, PageInfo, Table, Td, api, inputClass, intlDigits, primaryButton, quietButton, useApi } from "../ui";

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

/** One spreadsheet cell. Names are typed by strangers, so one that looks like a formula is kept as text. */
const cell = (v: string) => `"${(/^[=@\-\t\r]|^\+(?!\d+$)/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
const oneLine = (v: string) => v.replace(/\s+/g, " ").trim();

function spreadsheet(rows: Contact[]) {
  const lines = rows.map((c) => [c.name, c.phone, c.email, KIND[c.kind].one, c.business, c.joinedAt ? dayText(c.joinedAt) : ""].map(cell).join(","));
  return `\uFEFF${["Name,Phone,Email,Type,Business,Joined", ...lines].join("\r\n")}`;
}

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
  const [days, setDays] = useState("all");
  const [query, setQuery] = useState("");
  const [note, setNote] = useState("");
  const [copied, setCopied] = useState("");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    // eslint-disable-next-line react-hooks/purity -- "joined in the last N days" is counted from now
    const since = days === "all" ? 0 : Date.now() - Number(days) * 86400000;
    return (data?.contacts ?? []).filter(
      (c) => (kind === "all" || c.kind === kind) && (!since || (c.joinedAt && Date.parse(c.joinedAt) >= since)) && (!q || `${c.name} ${c.phone} ${c.email} ${c.business}`.toLowerCase().includes(q)),
    );
  }, [data, kind, days, query]);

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
    <button type="button" data-testid={`copy-${what}`} disabled={!count} onClick={() => void copy(what, text())} className={`inline-flex items-center gap-1.5 ${quietButton}`}>
      {copied === what ? <Check size={14} /> : <Copy size={14} />} {copied === what ? "Copied" : label}
    </button>
  );

  return (
    <>
      <PageInfo>
        Everyone with an account: business owners, agents and installers. Copy and Download use the people shown below, so choose a type or search first. Numbers include the
        country code and repeated numbers are copied once. &quot;Phone contacts&quot; is a file you open on your phone to save everyone at once, then pick them in WhatsApp. People
        who only bought WiFi are under Send messages.
      </PageInfo>

      <div className="mb-4 flex flex-wrap gap-2">
        {(["all", ...KINDS] as const).map((k) => (
          <button
            key={k}
            type="button"
            data-testid={`kind-${k}`}
            aria-pressed={kind === k}
            onClick={() => { setKind(k); setAsking(false); }}
            className={`rounded-full border px-4 py-2 text-sm font-semibold ${kind === k ? "border-primary bg-primary text-on-primary" : "border-line bg-surface text-ink-2 hover:bg-soft"}`}
          >
            {k === "all" ? "Everyone" : KIND[k].many} {k === "all" ? data.contacts.length : data.contacts.filter((c) => c.kind === k).length}
          </button>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search size={16} className="absolute left-3 top-3 text-faint" />
          <input value={query} onChange={(e) => { setQuery(e.target.value); setAsking(false); }} placeholder="Search by name, number, email or business" className={`${inputClass} pl-9`} />
        </div>
        <select aria-label="When they joined" value={days} onChange={(e) => { setDays(e.target.value); setAsking(false); }} className={`${inputClass} sm:max-w-[190px]`}>
          <option value="all">Joined any time</option>
          <option value="1">Last 24 hours</option>
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
        </select>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {copyButton("phones", `Copy ${plural(phones.length, "number")}`, phones.length, () => phones.join("\n"))}
        {copyButton("emails", `Copy ${plural(emails.length, "email")}`, emails.length, () => emails.join(", "))}
        {copyButton("all", "Copy names, numbers and emails", rows.length, () => rows.map((c) => [c.name, c.phone, c.email].map(oneLine).join("\t")).join("\n"))}
        <button type="button" data-testid="download-csv" disabled={!rows.length} onClick={() => save(spreadsheet(rows), "text/csv", `${file}.csv`)} className={`inline-flex items-center gap-1.5 ${quietButton}`}>
          <Download size={14} /> Excel file
        </button>
        <button type="button" data-testid="download-vcf" disabled={!phones.length} onClick={() => save(phoneBook(rows), "text/vcard", `${file}.vcf`)} className={`inline-flex items-center gap-1.5 ${quietButton}`}>
          <Download size={14} /> Phone contacts
        </button>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm text-ink-2" data-testid="invite-line">
        <MessageCircle size={16} className="shrink-0" />
        {noLink.length < KINDS.length && <span>New {KINDS.filter((k) => data.groups[k]).map((k) => KIND[k].many.toLowerCase()).join(" and ")} are texted their WhatsApp group link automatically.</span>}
        {noLink.length > 0 && (
          <span>
            No group link yet for {noLink.map((k) => KIND[k].many.toLowerCase()).join(", ")}. <Link href="/super-admin/settings" className="font-semibold underline">Add it in Settings</Link>
          </span>
        )}
        {waitingNumbers > 0 && !asking && (
          <button type="button" data-testid="invite-waiting" onClick={() => { setAsking(true); setNote(""); }} className={quietButton}>Invite {waitingNumbers} not invited yet</button>
        )}
        {asking && (
          <>
            <span className="font-semibold text-ink">Text {plural(waitingNumbers, "person").replace("persons", "people")} now?</span>
            <button type="button" data-testid="invite-confirm" disabled={busy} onClick={() => void invite()} className={primaryButton}>{busy ? "Sending…" : "Send"}</button>
            <button type="button" disabled={busy} onClick={() => setAsking(false)} className={quietButton}>Cancel</button>
          </>
        )}
        {note && <span role="status" className="font-semibold text-ink">{note}</span>}
      </div>

      <Card flush>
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
