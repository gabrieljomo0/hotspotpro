"use client";

// Super admin → Subscribers. Everyone who subscribed on the public Subscribe page (/subscribe), what
// they want to hear about, and how to reach them. Filter by topic, download as a spreadsheet (CSV).

import { useMemo, useState } from "react";
import { Download, Search, Trash2 } from "lucide-react";

import { Badge, Card, Loading, ago, api, inputClass, quietButton, useApi, PageInfo } from "../ui";

type Subscriber = { id: string; name: string; email?: string; phone?: string; topics: string[]; topicLabels: string[]; createdAt: string };

const csvCell = (v: string) => `"${v.replace(/"/g, '""')}"`;

export default function SubscribersPage() {
  const { data, error, reload } = useApi<{ subscribers: Subscriber[] }>("/api/super/subscribers", 30000);
  const [query, setQuery] = useState("");
  const [topic, setTopic] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const all = useMemo(() => data?.subscribers ?? [], [data]);
  const topicNames = useMemo(() => [...new Set(all.flatMap((s) => s.topicLabels))].sort(), [all]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all.filter((s) => (!topic || s.topicLabels.includes(topic)) && (!q || `${s.name} ${s.email ?? ""} ${s.phone ?? ""}`.toLowerCase().includes(q)));
  }, [all, query, topic]);

  function download() {
    const rows = [["Name", "WhatsApp / phone", "Email", "Topics", "Subscribed"], ...shown.map((s) => [s.name, s.phone ?? "", s.email ?? "", s.topicLabels.join("; "), s.createdAt.slice(0, 10)])];
    const blob = new Blob([rows.map((r) => r.map(csvCell).join(",")).join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `subscribers${topic ? `-${topic.replace(/\W+/g, "-").toLowerCase()}` : ""}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function remove(s: Subscriber) {
    if (!window.confirm(`Remove ${s.name} from the subscribers?`)) return;
    try {
      await api("/api/super/subscribers", { method: "POST", body: JSON.stringify({ action: "remove", id: s.id }) });
      setMessage({ ok: true, text: "Removed." });
      await reload();
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    }
  }

  return (
    <>
    <PageInfo>People who subscribed on the Subscribe page (/subscribe). Choose the topics and switch the page on or off under Website.</PageInfo>
    <Card>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input className={`${inputClass} pl-9`} placeholder="Search name, phone or email" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <select className={`${inputClass} max-w-xs`} value={topic} onChange={(e) => setTopic(e.target.value)} aria-label="Filter by topic">
          <option value="">All topics</option>
          {topicNames.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <button type="button" className={quietButton} disabled={shown.length === 0} onClick={download}><Download size={14} /> Download ({shown.length})</button>
      </div>
      {message && <p className={`mb-3 text-sm ${message.ok ? "text-ink" : "text-red-600"}`}>{message.text}</p>}
      {!data ? (
        <Loading error={error} />
      ) : shown.length === 0 ? (
        <p className="text-sm text-muted">{all.length === 0 ? "Nobody has subscribed yet." : "No subscriber matches that."}</p>
      ) : (
        <ul className="divide-y divide-line">
          {shown.map((s) => (
            <li key={s.id} className="flex flex-col gap-2 py-3 md:flex-row md:items-center md:justify-between" data-testid="subscriber-row">
              <div>
                <p className="font-semibold text-ink">{s.name}</p>
                <p className="text-sm text-ink-2">{[s.phone, s.email].filter(Boolean).join(" · ")}</p>
                <div className="mt-1 flex flex-wrap gap-1">
                  {s.topicLabels.map((t) => <Badge key={t} tone="blue">{t}</Badge>)}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs text-muted">{ago(s.createdAt)}</span>
                <button type="button" className={quietButton} aria-label={`Remove ${s.name}`} onClick={() => remove(s)}><Trash2 size={14} /></button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
    </>
  );
}
