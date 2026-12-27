"use client";

// Super admin -> Contacts. Name, number and email of everyone with an account (business owners, agents,
// installers), only for copying out or downloading: nothing else happens on this page except texting the
// WhatsApp group link to people who have not had it yet. New accounts get that text by themselves.

import Link from "next/link";
import { useMemo, useState } from "react";
import { MessageCircle } from "lucide-react";

import { PeriodPicker, newPeriod, selBounds, within, type PeriodSel } from "@/components/dashboard/routers/detail/PeriodPicker";
import { dayText } from "@/lib/dates";
import { ContactTools, plural, smallButton, unique } from "../ContactTools";
import { ListBar } from "../ListBar";
import { Badge, Card, Loading, PageInfo, Table, Td, api, intlDigits, primaryButton, quietButton, useApi } from "../ui";

type Kind = "owner" | "agent" | "installer";
type Contact = { id: string; kind: Kind; name: string; phone: string; email: string; business: string; tenantId: string; joinedAt: string | null; invitedAt: string | null };
type Data = { contacts: Contact[]; groups: Record<Kind, boolean> };

const KIND: Record<Kind, { one: string; many: string }> = {
  owner: { one: "Business owner", many: "Business owners" },
  agent: { one: "Agent", many: "Agents" },
  installer: { one: "Installer", many: "Installers" },
};
const KINDS = Object.keys(KIND) as Kind[];
export default function ContactsPage() {
  const { data, error, reload } = useApi<Data>("/api/super/contact-book", 60000);
  const [kind, setKind] = useState<Kind | "all">("all");
  const [period, setPeriod] = useState<PeriodSel>(() => newPeriod("all"));
  const [nowMs] = useState(() => Date.now());
  const [query, setQuery] = useState("");
  const [note, setNote] = useState("");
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

  const waiting = rows.filter((c) => c.phone && !c.invitedAt && data.groups[c.kind]);
  const waitingNumbers = unique(waiting.map((c) => c.phone)).length;
  const noLink = KINDS.filter((k) => !data.groups[k]);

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
          <ContactTools title={kind === "all" ? "Contacts" : KIND[kind].many} people={rows.map((c) => ({ ...c, type: KIND[c.kind].one }))}>
            {waitingNumbers > 0 && (
              <button type="button" data-testid="invite-waiting" onClick={() => { setAsking(true); setNote(""); }} className={smallButton}>
                <MessageCircle size={14} /> Invite {waitingNumbers} to the group
              </button>
            )}
          </ContactTools>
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
