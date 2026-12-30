"use client";

// The businesses installers built for people: who has them now, open one, or give it back to an installer.

import Link from "next/link";
import { Fragment, useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";

import { askConfirm } from "@/components/dashboard/shared/askConfirm";
import { openDashboard } from "../openDashboard";
import { ClientPanel } from "./ClientPanel";
import { Toggle } from "../Toggle";
import { Badge, Card, Loading, Table, Td, ago, api, inputClass, primaryButton, quietButton, when } from "../ui";

type Client = {
  id: string; businessName: string; clientName: string; clientPhone: string; createdAt: string; handover: "setup" | "done"; handedOverAt: string | null;
  clientSignedIn: boolean; support: { mode: "view" | "edit"; untilMs: number | null } | null; codeUntil: number | null;
  /** The client may set up their own MoMo or payment gateway. */
  ownPayments: boolean;
  clientId: string; clientEmail: string;
  /** Who ended the connection with the installer. */
  ended: "installer" | "client" | null;
  installer: { id: string; name: string; phone: string; tenantId: string; approved: boolean };
};
export type ClientList = { clients: Client[]; installers: { id: string; name: string; business: string }[] };

function State({ c }: { c: Client }) {
  if (c.handover === "setup") return <Badge tone="blue">Being built</Badge>;
  if (c.ended) return <Badge tone="grey">{c.ended === "client" ? "Client ended it" : "Installer left"}</Badge>;
  if (c.support) return <Badge tone="green">{`Installer has access${c.support.untilMs ? ` until ${when(new Date(c.support.untilMs).toISOString())}` : ""}`}</Badge>;
  return <><Badge tone="grey">Handed over</Badge>{c.codeUntil && <span className="block pt-1 text-xs text-muted">Installer asked for access</span>}{!c.clientSignedIn && <span className="block pt-1 text-xs text-muted">Client not signed in yet</span>}</>;
}

export function ClientBusinesses({ list, error, query, reload, say, only }: {
  /** On that business's own page: just its row. */
  only?: string;
  list: ClientList | null; error: string | null; query: string; reload: () => unknown; say: (m: { ok: boolean; text: string } | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  /** The client whose panel is open. */
  const [shownId, setShownId] = useState("");
  /** The business being given to an installer, and to whom. */
  const [giving, setGiving] = useState<{ id: string; to: string } | null>(null);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (list?.clients ?? []).filter((c) => (only ? c.id === only : !q) || `${c.clientId} ${c.businessName} ${c.clientName} ${c.clientPhone} ${c.clientEmail} ${c.installer.name} ${c.installer.phone}`.toLowerCase().includes(q));
  }, [list, query, only]);

  async function run(work: () => Promise<unknown>, done: string) {
    setBusy(true);
    say(null);
    try {
      await work();
      if (done) say({ ok: true, text: done });
      await reload();
    } catch (e) {
      say({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }
  const post = (body: object) => api("/api/super/installer-clients", { method: "POST", body: JSON.stringify(body) });

  async function give(c: Client) {
    const to = list?.installers.find((i) => i.id === giving?.to);
    if (!to) return;
    if (!(await askConfirm(`Give "${c.businessName}" to ${to.name} to work on? They can open it and make changes, without the client's code, until you or the client close it.`, "Give access", { calm: true }))) return;
    setGiving(null);
    await run(() => post({ id: c.id, action: "give", installerId: to.id }), `${to.name} can work on ${c.businessName} now.`);
  }

  if (!list) return <Loading error={error} />;
  const small = `${quietButton} py-1.5!`;
  return (
    <Card flush>
      <Table head={["Business", "Client", "Built by", "Handed over", "Now", "Own MoMo setup", ""]} empty={shown.length ? undefined : query ? "Nothing matches." : "Installers have not built any client business yet."}>
        {shown.map((c) => (
          <Fragment key={c.id}>
          <tr className="align-top" data-testid="client-business">
            <Td>{only ? <span className="font-semibold text-ink">{c.businessName}</span> : <button type="button" aria-expanded={shownId === c.id} onClick={() => setShownId(shownId === c.id ? "" : c.id)} className="inline-flex items-center gap-1 text-left font-semibold text-ink hover:underline" data-testid="client-show">{c.businessName}<ChevronDown size={14} className={`shrink-0 transition ${shownId === c.id ? "rotate-180" : ""}`} /></button>}<span className="block font-mono text-xs text-muted">{c.clientId}</span></Td>
            <Td>{c.clientName}<span className="block text-xs text-muted">{c.clientPhone}</span>{c.clientEmail && <span className="block text-xs text-muted [overflow-wrap:anywhere]">{c.clientEmail}</span>}</Td>
            <Td>{c.installer.tenantId ? <Link href={`/super-admin/businesses/${encodeURIComponent(c.installer.tenantId)}`} className="hover:underline">{c.installer.name}</Link> : c.installer.name}<span className="block text-xs text-muted">{c.installer.approved ? c.installer.phone : "Not an approved installer"}</span></Td>
            <Td className="whitespace-nowrap">{c.handedOverAt ? ago(c.handedOverAt) : "—"}</Td>
            <Td><State c={c} /></Td>
            <Td>
              <Toggle
                on={c.ownPayments}
                label={`${c.businessName}: client sets up their own MoMo`}
                testId="client-payments"
                onChange={(on) => { if (!busy) void run(() => post({ id: c.id, action: "payments", on }), on ? `${c.clientName} can set up their own MoMo now.` : `Only you can change the payment settings of ${c.businessName} now.`); }}
              />
            </Td>
            <Td>
              <span className="flex flex-wrap items-center justify-end gap-2">
                {giving?.id === c.id ? (
                  <>
                    <select aria-label="Installer" value={giving.to} onChange={(e) => setGiving({ id: c.id, to: e.target.value })} className={`${inputClass} w-auto! max-w-52 py-1.5!`} data-testid="give-to">
                      <option value="">Choose an installer</option>
                      {list.installers.map((i) => <option key={i.id} value={i.id}>{i.name}{i.business ? ` (${i.business})` : ""}</option>)}
                    </select>
                    <button type="button" disabled={busy || !giving.to} className={`${primaryButton} py-1.5!`} onClick={() => void give(c)} data-testid="give-save">Give access</button>
                    <button type="button" className={small} onClick={() => setGiving(null)}>Cancel</button>
                  </>
                ) : (
                  <>
                    <button type="button" disabled={busy} className={`${primaryButton} py-1.5!`} onClick={() => void run(() => openDashboard(c.id), "")} data-testid="client-open">Open</button>
                    {c.handover === "done" && c.support && <button type="button" disabled={busy} className={small} onClick={() => void run(() => post({ id: c.id, action: "close" }), `${c.installer.name} no longer has access to ${c.businessName}.`)} data-testid="client-close">Close access</button>}
                    {!(c.handover === "done" && c.support) && <button type="button" disabled={busy} className={small} onClick={() => setGiving({ id: c.id, to: c.installer.approved ? c.installer.id : "" })} data-testid="client-give">{c.handover === "done" ? "Give back to installer" : "Change installer"}</button>}
                  </>
                )}
              </span>
            </Td>
          </tr>
          {shownId === c.id && !only && <tr><td colSpan={7} className="bg-soft-2 px-5 py-4"><ClientPanel id={c.id} /></td></tr>}
          </Fragment>
        ))}
      </Table>
    </Card>
  );
}
