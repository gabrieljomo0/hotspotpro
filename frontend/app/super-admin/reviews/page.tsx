"use client";

// Super admin → Device reviews. What people wrote about the equipment they use: approve to show it on /reviews and
// the landing page, reject, or remove.

import { askConfirm } from "@/components/dashboard/shared/askConfirm";
import { Stars } from "@/app/reviews/Stars";
import { useMemo, useState } from "react";
import { Trash2 } from "lucide-react";

import { ListBar } from "../ListBar";
import { Card, Loading, PageInfo, Table, Td, ago, api, dangerButton, primaryButton, quietButton, useApi } from "../ui";

type Row = { id: string; name: string; business: string; phone: string; device: string; stars: number; text: string; status: "pending" | "approved" | "rejected"; createdAt: string };
const TABS = [["pending", "Waiting"], ["approved", "Published"], ["rejected", "Rejected"]] as const;

export default function DeviceReviewsPage() {
  const { data, error, reload } = useApi<{ reviews: Row[] }>("/api/super/reviews", 30000);
  const [tab, setTab] = useState<Row["status"]>("pending");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const all = useMemo(() => data?.reviews ?? [], [data]);
  const q = query.trim().toLowerCase();
  const shown = all.filter((r) => r.status === tab && (!q || `${r.device} ${r.name} ${r.business} ${r.phone} ${r.text}`.toLowerCase().includes(q)));

  async function act(r: Row, action: "approve" | "reject" | "remove", done: string) {
    if (action === "remove" && !(await askConfirm(`Remove ${r.name}'s review of ${r.device} for good?`, "Remove"))) return;
    setBusy(true); setMessage(null);
    try {
      await api("/api/super/reviews", { method: "POST", body: JSON.stringify({ action, id: r.id }) });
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
      <PageInfo>Ratings that people with an account gave the equipment they use. A review shows on the Device ratings page (/reviews) and the landing page once you approve it. Someone who changes their review sends it here again. Switch the part on or off under Super admin → Landing page.</PageInfo>
      <ListBar query={query} onQuery={setQuery} placeholder="Search by device or person" testId="reviews" value={tab} onPick={setTab} pills={TABS.map(([id, label]) => ({ id, label, count: all.filter((r) => r.status === id).length }))} />
      {message && <p role="status" className={`mb-3 text-sm font-semibold ${message.ok ? "text-ink" : "text-red-600"}`}>{message.text}</p>}
      {!data ? <Loading error={error} /> : (
        <Card flush>
          <Table head={["Device", "Review", "By", "Written", ""]} empty={shown.length ? undefined : query ? "Nothing matches." : tab === "pending" ? "No reviews waiting." : "Nothing here."}>
            {shown.map((r) => (
              <tr key={r.id} className="align-top" data-testid="super-review">
                <Td><span className="block font-semibold text-ink">{r.device}</span><Stars value={r.stars} size={14} /></Td>
                <Td><span className="block min-w-56 max-w-xl whitespace-pre-line [overflow-wrap:anywhere]">{r.text}</span></Td>
                <Td>{r.name}{r.business && r.business !== r.name && <span className="block text-xs text-muted">{r.business}</span>}{r.phone && <span className="block text-xs text-muted">{r.phone}</span>}</Td>
                <Td className="whitespace-nowrap">{ago(r.createdAt)}</Td>
                <Td>
                  <span className="flex flex-wrap justify-end gap-2">
                    {r.status !== "approved" && <button type="button" className={`${primaryButton} py-1.5!`} disabled={busy} onClick={() => act(r, "approve", "Published.")} data-testid="review-approve">Approve</button>}
                    {r.status !== "rejected" && <button type="button" className={`${quietButton} py-1.5!`} disabled={busy} onClick={() => act(r, "reject", r.status === "approved" ? "Taken off the website." : "Rejected.")}>{r.status === "approved" ? "Unpublish" : "Reject"}</button>}
                    <button type="button" className={`${dangerButton} px-2.5! py-1.5!`} disabled={busy} aria-label={`Remove the review of ${r.device}`} title="Remove" onClick={() => act(r, "remove", "Removed.")}><Trash2 size={14} /></button>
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
