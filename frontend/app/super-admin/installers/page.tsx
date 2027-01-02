"use client";

// Super admin → Installers. Applications from the public Certified Installers page (/installers):
// approving somebody lists them publicly and opens Client Sites for them. Client businesses: everything
// installers built for people, to look into, or to give back to an installer to work on.

import { askConfirm } from "@/components/dashboard/shared/askConfirm";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Trash2 } from "lucide-react";

import { ClientActivity } from "./ClientActivity";
import { openDashboard } from "../openDashboard";
import { ClientBusinesses, type ClientList } from "./ClientBusinesses";

import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { ListBar } from "../ListBar";
import { Badge, Card, Loading, Table, Td, ago, api, dangerButton, primaryButton, quietButton, useApi, PageInfo } from "../ui";

type Application = {
  id: string; name: string; business?: string; phone: string; email?: string; region: string; town?: string;
  tenantId: string | null; accountId?: string;
  brands: string[]; experience?: string; status: "pending" | "approved" | "rejected"; createdAt: string;
};
const TABS = [["pending", "Waiting"], ["approved", "Certified"], ["rejected", "Rejected"], ["clients", "Client businesses"], ["activity", "Client activity"]] as const;

export default function InstallersPage() {
  const { data, error, reload } = useApi<{ applications: Application[] }>("/api/super/installer-apps", 30000);
  const built = useApi<ClientList>("/api/super/installer-clients", 30000);
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("pending");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const all = useMemo(() => data?.applications ?? [], [data]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all.filter((a) => a.status === tab && (!q || `${a.name} ${a.business ?? ""} ${a.phone} ${a.region} ${a.town ?? ""}`.toLowerCase().includes(q)));
  }, [all, tab, query]);

  async function act(a: Application, action: "approve" | "reject" | "remove", done: string) {
    if (action === "reject" && !(await askConfirm(`Reject ${a.name}? They are not listed as a certified installer and cannot build client sites.`, "Reject"))) return;
    if (action === "remove" && !(await askConfirm(`Remove ${a.name}'s application for good?`, "Remove"))) return;
    setBusy(true);
    setMessage(null);
    try {
      await api("/api/super/installer-apps", { method: "POST", body: JSON.stringify({ action, id: a.id }) });
      setMessage({ ok: true, text: done });
      await reload();
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  const pills = TABS.map(([id, label]) => ({ id, label, count: id === "activity" ? undefined : id === "clients" ? built.data?.clients.length ?? 0 : all.filter((a) => a.status === id).length }));
  const clientsOf = (a: Application) => (built.data?.clients ?? []).filter((c) => c.installer.id === a.accountId).length;

  return (
    <>
    <PageInfo>Requests for installer access, from New client site on a dashboard or the Certified Installers page (/installers). Approve someone to list them publicly and let them build businesses for clients. Client businesses shows what installers built: click a name for its sales, activity and a notice, press Open to work in it with full access, or give it back to an installer to work on. Switch the page on or off under Super admin → Landing page. Own MoMo setup, on a client business: when it is on, the client sets up their own Mobile Money or payment gateway; when it is off, only you can, and what is already set keeps working.</PageInfo>
    {tab === "activity" ? <ListBar value={tab} onPick={(id) => { setMessage(null); setTab(id); }} testId="installers" pills={pills} /> : <ListBar
      query={query} onQuery={setQuery} placeholder={tab === "clients" ? "Search by client ID, name, email, phone or installer" : "Search by name, phone or place"} testId="installers" value={tab} onPick={(id) => { setMessage(null); setTab(id); }}
      pills={pills}
    />}
    {message && <p role="status" className={`mb-3 text-sm font-semibold ${message.ok ? "text-ink" : "text-red-600"}`}>{message.text}</p>}
    {tab === "activity" ? <ClientActivity /> : tab === "clients" ? <ClientBusinesses list={built.data} error={built.error} query={query} reload={built.reload} say={setMessage} /> : !data ? <Loading error={error} /> : (
      <Card flush>
        <Table head={["Installer", "Contact", "Place", "Works with", "Applied", ""]} empty={shown.length ? undefined : query ? "No one matches." : tab === "pending" ? "No applications waiting." : "Nobody here."}>
          {shown.map((a) => (
            <tr key={a.id} className="align-top" data-testid="installer-app">
              <Td>
                <span className="flex items-center gap-1.5 font-semibold text-ink">{a.name}{a.experience && <InfoTip label={`About ${a.name}`}><span className="block max-w-sm whitespace-pre-line text-sm font-normal leading-6">{a.experience}</span></InfoTip>}</span>
                {a.business && <span className="block text-xs text-muted">{a.business}</span>}
              </Td>
              <Td>{a.phone}{a.email && <span className="block text-xs text-muted [overflow-wrap:anywhere]">{a.email}</span>}</Td>
              <Td>{[a.town, a.region].filter(Boolean).join(", ") || "—"}</Td>
              <Td><span className="flex flex-wrap gap-1">{a.brands.length ? a.brands.map((b) => <Badge key={b} tone="grey">{b}</Badge>) : "—"}</span></Td>
              <Td className="whitespace-nowrap">{ago(a.createdAt)}</Td>
              <Td>
                <span className="flex flex-wrap justify-end gap-2">
                  {a.tenantId && <button type="button" className={`${quietButton} py-1.5!`} disabled={busy} onClick={() => void openDashboard(a.tenantId).catch((e: Error) => setMessage({ ok: false, text: e.message }))} data-testid="installer-open">Open</button>}
                  {a.tenantId && <Link href={`/super-admin/announcements?business=${encodeURIComponent(a.tenantId)}`} className={`${quietButton} py-1.5!`}>Notice</Link>}
                  {clientsOf(a) > 0 && <button type="button" className={`${quietButton} py-1.5!`} onClick={() => { setMessage(null); setQuery(built.data?.clients.find((c) => c.installer.id === a.accountId)?.installer.name ?? a.name); setTab("clients"); }} data-testid="installer-their-clients">Clients {clientsOf(a)}</button>}
                  {a.status !== "approved" && <button type="button" className={`${primaryButton} py-1.5!`} disabled={busy} onClick={() => act(a, "approve", `${a.name} is now a certified installer and can build client sites.`)} data-testid="approve">Approve</button>}
                  {a.status !== "rejected" && <button type="button" className={`${quietButton} py-1.5!`} disabled={busy} onClick={() => act(a, "reject", a.status === "approved" ? `${a.name} is no longer listed.` : "Rejected.")}>{a.status === "approved" ? "Take off the list" : "Reject"}</button>}
                  <button type="button" className={`${dangerButton} px-2.5! py-1.5!`} disabled={busy} aria-label={`Remove ${a.name}`} title="Remove" onClick={() => act(a, "remove", "Removed.")}><Trash2 size={14} /></button>
                </span>
              </Td>
            </tr>
          ))}
        </Table>
      </Card>
    )}
    </>
  );
}
