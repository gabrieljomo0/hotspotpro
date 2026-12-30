"use client";

// Businesses -> People: everyone with a login, each person once, with the business they belong to. Copy and
// Download use the people in the list. The WhatsApp group link is texted from here to those who have not had it.

import Link from "next/link";
import { useMemo, useState } from "react";
import { MessageCircle } from "lucide-react";

import { PeriodPicker, newPeriod, selBounds, within, type PeriodSel } from "@/components/dashboard/routers/detail/PeriodPicker";
import { dayText } from "@/lib/dates";
import { ContactTools, plural, smallButton } from "../ContactTools";
import { ListBar } from "../ListBar";
import { Badge, Card, Loading, PageInfo, Table, Td, ago, api, inputClass, primaryButton, quietButton, useApi } from "../ui";
import { ClearDialog, type ClearAsk } from "./ClearDialog";
import { PersonMenu, openPerson, type Kind, type PeopleData, type PersonRow } from "./PersonMenu";

const KIND: Record<Kind, { one: string; many: string }> = {
  owner: { one: "Owner", many: "Owners" },
  agent: { one: "Agent", many: "Agents" },
  staff: { one: "Staff", many: "Staff" },
  installer: { one: "Installer", many: "Installers" },
  "super admin": { one: "Super admin", many: "Super admin" },
};
const KINDS = Object.keys(KIND) as Kind[];
const isKind = (p: PersonRow, k: Kind | "all") => k === "all" || p.kind === k || (k === "installer" && !!p.certified);

export function PeopleList() {
  const { data, error, reload } = useApi<PeopleData>("/api/super/people", 60000);
  const [kind, setKind] = useState<Kind | "all">("all");
  const [business, setBusiness] = useState("");
  const [period, setPeriod] = useState<PeriodSel>(() => newPeriod("all"));
  const [nowMs] = useState(() => Date.now());
  const [query, setQuery] = useState("");
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [clearing, setClearing] = useState<ClearAsk | null>(null);

  // Everything but the kind, so each kind can say how many it has.
  const found = useMemo(() => {
    const q = query.trim().toLowerCase();
    const { start, end } = selBounds(period, nowMs, 0);
    return (data?.people ?? []).filter((p) =>
      (!business || p.tenantId === business) &&
      (period.id === "all" || (!!p.joinedAt && within(Date.parse(p.joinedAt), start, end, false))) &&
      (!q || `${p.name} ${p.email} ${p.phone} ${p.business} ${p.routers?.join(" ") ?? ""}`.toLowerCase().includes(q)));
  }, [data, business, period, nowMs, query]);
  const businesses = useMemo(() => [...new Map((data?.people ?? []).filter((p) => p.tenantId).map((p) => [p.tenantId, p.business])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [data]);

  if (!data) return <Loading error={error} />;
  const rows = found.filter((p) => isKind(p, kind));
  const waiting = rows.filter((p) => p.waiting.length > 0);
  const noLink = (["owner", "agent", "installer"] as const).filter((k) => !data.groups[k]);

  async function invite() {
    setBusy(true);
    try {
      const r = await api<{ sent: number; failed: number }>("/api/super/contact-book", { method: "POST", body: JSON.stringify({ ids: waiting.flatMap((p) => p.waiting) }) });
      setNote({ ok: !r.failed, text: `Invitation sent to ${r.sent}.${r.failed ? ` ${r.failed} failed: check your SMS settings.` : ""}` });
      await reload();
    } catch (e) {
      setNote({ ok: false, text: e instanceof Error ? e.message : "Could not send." });
    }
    setAsking(false);
    setBusy(false);
  }

  return (
    <>
      <PageInfo>
        Everyone with a login, each person once, with the business they belong to. Open takes you into an agent&apos;s own portal, or the business of anybody else, with full access. The
        three dots hold the rest, such as deleting an agent without touching the business. Copy and Download use the people in the list; &quot;Phone contacts&quot; is a file you open on
        your phone to save everyone at once. New accounts are texted their WhatsApp group link by themselves once its link is in Settings.
      </PageInfo>
      <ListBar
        query={query} onQuery={(v) => { setQuery(v); setAsking(false); }} placeholder="Search by name, number, email, business or router"
        testId="kind" value={kind} onPick={(k) => { setKind(k); setAsking(false); }}
        pills={(["all", ...KINDS] as const).map((k) => ({ id: k, label: k === "all" ? "Everyone" : KIND[k].many, count: found.filter((p) => isKind(p, k)).length }))}
      >
        <select value={business} onChange={(e) => { setBusiness(e.target.value); setAsking(false); }} aria-label="Business" data-testid="people-business" className={`${inputClass} w-auto! max-w-52`}>
          <option value="">All businesses</option>
          {businesses.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
        <span className="text-xs font-semibold text-muted">Joined</span>
        <PeriodPicker value={period} onChange={(v) => { setPeriod(v); setAsking(false); }} nowMs={nowMs} testId="joined-period" />
      </ListBar>

      {noLink.length > 0 && (
        <p className="mb-3 text-sm text-ink-2">No WhatsApp group link yet for {noLink.map((k) => KIND[k].many.toLowerCase()).join(", ")}. <Link href="/super-admin/settings" className="font-semibold underline">Add it in Settings</Link></p>
      )}
      {note && <p role="status" className={`mb-3 text-sm font-semibold ${note.ok ? "text-ink" : "text-red-600"}`}>{note.text}</p>}

      <Card
        flush
        title={plural(rows.length, "person").replace("persons", "people")}
        action={(
          <ContactTools title={kind === "all" ? "People" : KIND[kind].many} people={rows.filter((p) => p.contact).map((p) => ({ ...p, type: KIND[p.kind].one }))}>
            {waiting.length > 0 && (
              <button type="button" data-testid="invite-waiting" onClick={() => { setAsking(true); setNote(null); }} className={smallButton}>
                <MessageCircle size={14} /> Invite {waiting.length} to the group
              </button>
            )}
          </ContactTools>
        )}
      >
        {asking && (
          <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3 text-sm md:px-5">
            <span className="font-semibold text-ink">Text the WhatsApp group link to {plural(waiting.length, "person").replace("persons", "people")} who have not had it?</span>
            <button type="button" data-testid="invite-confirm" disabled={busy} onClick={() => void invite()} className={primaryButton}>{busy ? "Sending…" : "Send"}</button>
            <button type="button" disabled={busy} onClick={() => setAsking(false)} className={quietButton}>Cancel</button>
          </div>
        )}
        <Table head={["Person", "Number", "Role", "Business", "Status", "Joined", ""]} empty={rows.length ? undefined : "No one matches."}>
          {rows.map((p) => (
            <tr key={p.id} data-testid="person-row">
              <Td>
                <span className="block font-semibold text-ink">{p.name || "—"}</span>
                {p.email && <span className="block text-xs text-muted [overflow-wrap:anywhere]">{p.email}</span>}
              </Td>
              <Td className="whitespace-nowrap font-mono">{p.phone || "—"}</Td>
              <Td><span className="flex flex-wrap gap-1"><Badge tone={p.kind === "super admin" || p.kind === "agent" ? "blue" : p.kind === "owner" ? "green" : "grey"}>{KIND[p.kind].one}</Badge>{p.certified && <Badge tone="grey">Installer</Badge>}</span></Td>
              <Td>
                {p.tenantId ? <Link href={`/super-admin/businesses/${p.tenantId}`} className="font-semibold text-ink hover:underline">{p.business}</Link> : p.business || "—"}
                {!!p.routers?.length && <span className="block text-xs text-muted">Router: {p.routers.join(", ")}</span>}
              </Td>
              <Td><Badge tone={/^active$/i.test(p.status) ? "green" : /suspend/i.test(p.status) ? "red" : "amber"}>{p.status || "—"}</Badge></Td>
              <Td className="whitespace-nowrap">
                {dayText(p.joinedAt) || "—"}
                {p.lastLoginAt !== undefined && <span className="block text-xs text-muted">Signed in {ago(p.lastLoginAt)}</span>}
                {p.invitedAt && <span className="block text-xs text-muted">Group link sent {dayText(p.invitedAt)}</span>}
              </Td>
              <Td>
                <span className="flex items-center justify-end gap-2">
                  {p.tenantId && <button type="button" className={`${quietButton} py-1.5!`} onClick={() => { setNote(null); void openPerson(p).catch((e: Error) => setNote({ ok: false, text: e.message })); }} data-testid="person-open">Open</button>}
                  <PersonMenu person={p} say={setNote} reload={reload} onDeleteBusiness={() => { setNote(null); setClearing({ what: "delete", rows: [{ id: p.tenantId, name: p.business }] }); }} />
                </span>
              </Td>
            </tr>
          ))}
        </Table>
      </Card>
      {clearing && <ClearDialog ask={clearing} onClose={() => setClearing(null)} onDone={(text) => { setClearing(null); setNote({ ok: true, text }); void reload(); }} />}
    </>
  );
}
