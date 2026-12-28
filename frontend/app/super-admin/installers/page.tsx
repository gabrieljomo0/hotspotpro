"use client";

// Super admin → Installers. Applications from the public Certified Installers page (/installers).
// Approve to list someone publicly, reject, or remove. Approved installers show with a badge.

import { askConfirm } from "@/components/dashboard/shared/askConfirm";
import { useMemo, useState } from "react";
import { Trash2 } from "lucide-react";

import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { ListBar } from "../ListBar";
import { Badge, Card, Loading, Table, Td, ago, api, dangerButton, primaryButton, quietButton, useApi, PageInfo } from "../ui";

type Application = {
  id: string; name: string; business?: string; phone: string; email?: string; region: string; town?: string;
  brands: string[]; experience?: string; status: "pending" | "approved" | "rejected"; createdAt: string;
};
const TABS = [["pending", "Waiting"], ["approved", "Certified"], ["rejected", "Rejected"]] as const;

export default function InstallersPage() {
  const { data, error, reload } = useApi<{ applications: Application[] }>("/api/super/installer-apps", 30000);
  const [tab, setTab] = useState<Application["status"]>("pending");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const all = useMemo(() => data?.applications ?? [], [data]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all.filter((a) => a.status === tab && (!q || `${a.name} ${a.business ?? ""} ${a.phone} ${a.region} ${a.town ?? ""}`.toLowerCase().includes(q)));
  }, [all, tab, query]);

  async function act(a: Application, action: "approve" | "reject" | "remove", done: string) {
    if (action === "reject" && !(await askConfirm(`Reject ${a.name}? They are not listed as a certified installer.`, "Reject"))) return;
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

  return (
    <>
    <PageInfo>Applications from the Certified Installers page (/installers). Approve someone to list them publicly. Switch the page on or off under Super admin → Landing page.</PageInfo>
    <ListBar
      query={query} onQuery={setQuery} placeholder="Search by name, phone or place" testId="installers" value={tab} onPick={setTab}
      pills={TABS.map(([id, label]) => ({ id, label, count: all.filter((a) => a.status === id).length }))}
    />
    {message && <p role="status" className={`mb-3 text-sm font-semibold ${message.ok ? "text-ink" : "text-red-600"}`}>{message.text}</p>}
    {!data ? <Loading error={error} /> : (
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
                  {a.status !== "approved" && <button type="button" className={`${primaryButton} py-1.5!`} disabled={busy} onClick={() => act(a, "approve", `${a.name} is now a certified installer.`)} data-testid="approve">Approve</button>}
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
