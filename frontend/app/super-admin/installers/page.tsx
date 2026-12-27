"use client";

// Super admin → Installers. Applications from the public Certified Installers page (/installers).
// Approve to list someone publicly, reject, or remove. Approved installers show with a badge.

import { askConfirm } from "@/components/dashboard/shared/askConfirm";
import { useMemo, useState } from "react";
import { Search, Trash2 } from "lucide-react";

import { Badge, Card, Loading, ago, api, inputClass, quietButton, useApi, PageInfo } from "../ui";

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
    <PageInfo>Applications from the Certified Installers page (/installers). Approve someone to list them publicly. Switch the page on or off under Landing menu.</PageInfo>
    <Card>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border border-line p-1" role="tablist">
          {TABS.map(([key, label]) => {
            const count = all.filter((a) => a.status === key).length;
            return (
              <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)} className={`rounded-md px-3 py-1.5 text-sm font-semibold ${tab === key ? "bg-primary text-on-primary" : "text-muted"}`}>
                {label} ({count})
              </button>
            );
          })}
        </div>
        <div className="relative w-full max-w-xs">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input className={`${inputClass} pl-9`} placeholder="Search name, phone or region" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
      </div>
      {message && <p className={`mb-3 text-sm ${message.ok ? "text-ink" : "text-red-600"}`}>{message.text}</p>}
      {!data ? (
        <Loading error={error} />
      ) : shown.length === 0 ? (
        <p className="text-sm text-muted">{tab === "pending" ? "No applications waiting." : "Nobody here."}</p>
      ) : (
        <ul className="divide-y divide-line">
          {shown.map((a) => (
            <li key={a.id} className="flex flex-col gap-3 py-4 md:flex-row md:items-start md:justify-between" data-testid="installer-app">
              <div>
                <p className="font-semibold text-ink">{a.name}{a.business ? ` · ${a.business}` : ""} {a.status === "approved" && <Badge tone="green">Certified</Badge>}</p>
                <p className="text-sm text-ink-2">{[a.phone, a.email].filter(Boolean).join(" · ")}</p>
                <p className="text-sm text-ink-2">{[a.town, a.region].filter(Boolean).join(", ")} · applied {ago(a.createdAt)}</p>
                <div className="mt-1 flex flex-wrap gap-1">{a.brands.map((b) => <Badge key={b} tone="blue">{b}</Badge>)}</div>
                {a.experience && <p className="mt-2 max-w-2xl whitespace-pre-line text-sm text-muted">{a.experience}</p>}
              </div>
              <div className="flex shrink-0 gap-2">
                {a.status !== "approved" && <button type="button" className={quietButton} disabled={busy} onClick={() => act(a, "approve", `${a.name} is now a certified installer.`)} data-testid="approve">Approve</button>}
                {a.status !== "rejected" && <button type="button" className={quietButton} disabled={busy} onClick={() => act(a, "reject", a.status === "approved" ? `${a.name} is no longer listed.` : "Rejected.")}>{a.status === "approved" ? "Take off the list" : "Reject"}</button>}
                <button type="button" className={quietButton} disabled={busy} aria-label={`Remove ${a.name}`} onClick={() => act(a, "remove", "Removed.")}><Trash2 size={14} /></button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
    </>
  );
}
