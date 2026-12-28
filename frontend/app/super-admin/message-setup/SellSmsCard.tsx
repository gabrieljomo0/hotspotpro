"use client";

// Message setup → SMS for businesses: the bundles a business can buy when it has no SMS company of its own, who has
// SMS left, and giving some for free.

import { useState } from "react";
import Link from "next/link";
import { Plus, Trash2 } from "lucide-react";

import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import type { Connections } from "../connections";
import { Badge, Card, inputClass, primaryButton, quietButton } from "../ui";
import { useAction } from "./useAction";

type Row = { id?: string; sms: string; price: string };

export function SellSmsCard({ data, reload }: { data: Connections; reload: () => Promise<void> }) {
  const { bundles, holders, businesses, currency } = data.smsSale;
  const { busy, note, run } = useAction(reload);
  const [rows, setRows] = useState<Row[]>(() => bundles.map((b) => ({ id: b.id, sms: String(b.sms), price: String(b.price) })));
  const [give, setGive] = useState({ tenantId: "", count: "" });
  const smsReady = data.sms.enabled && !!data.sms.saved[data.sms.gateway]?.last4;
  const edit = (i: number, change: Partial<Row>) => setRows((l) => l.map((r, j) => (j === i ? { ...r, ...change } : r)));

  return (
    <Card
      title="SMS for businesses"
      action={
        <span className="flex items-center gap-2">
          <Badge tone={bundles.length && smsReady ? "green" : "amber"}>{!bundles.length ? "No price yet" : smsReady ? "Ready to sell" : "Waiting for your SMS account"}</Badge>
          <InfoTip label="How selling SMS works">
            A business texts its own customers with its own SMS company, or buys SMS here and they go out through your account. It pays with Mobile Money or card into the account you chose
            for Add-ons under Receive payments. Keep enough SMS with your SMS company for what you sell. Businesses see it once you release &quot;Buy SMS&quot; under New features.
          </InfoTip>
        </span>
      }
    >
      <div className="grid gap-8 lg:grid-cols-2">
        <div className="min-w-0">
          <p className="mb-2 text-sm font-bold text-ink">Bundles</p>
          <div className="space-y-2">
            {rows.map((r, i) => (
              <div key={r.id ?? `new-${i}`} className="flex items-center gap-2" data-testid="sms-bundle">
                <input value={r.sms} onChange={(e) => edit(i, { sms: e.target.value.replace(/\D/g, "") })} inputMode="numeric" placeholder="How many" aria-label="How many SMS" className={`${inputClass} min-w-0 flex-1`} />
                <span className="text-sm text-muted">SMS for {currency}</span>
                <input value={r.price} onChange={(e) => edit(i, { price: e.target.value.replace(/[^\d.]/g, "") })} inputMode="decimal" placeholder="Price" aria-label="Price" className={`${inputClass} min-w-0 flex-1`} />
                <button type="button" className={quietButton} aria-label="Remove this bundle" onClick={() => setRows((l) => l.filter((_, j) => j !== i))}><Trash2 size={14} /></button>
              </div>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {rows.length < 8 && <button type="button" className={`${quietButton} inline-flex items-center gap-1.5`} onClick={() => setRows((l) => [...l, { sms: "", price: "" }])} data-testid="sms-bundle-add"><Plus size={14} /> Add a bundle</button>}
            <button
              type="button" className={primaryButton} disabled={busy || rows.some((r) => !r.sms || !r.price)} data-testid="sms-bundle-save"
              onClick={() => void run({ action: "sms-bundles", bundles: rows.map((r) => ({ id: r.id, sms: Number(r.sms), price: Number(r.price) })) }, "Bundles saved.")}
            >Save bundles</button>
          </div>
        </div>
        <div className="min-w-0">
          <p className="mb-2 flex items-center gap-1.5 text-sm font-bold text-ink">Give SMS <InfoTip label="About giving SMS">Adds SMS to a business for free. A minus number, like -50, takes some back.</InfoTip></p>
          <div className="flex flex-wrap items-center gap-2">
            <select value={give.tenantId} onChange={(e) => setGive((g) => ({ ...g, tenantId: e.target.value }))} aria-label="Business" className={`${inputClass} min-w-40 flex-1`} data-testid="sms-give-to">
              <option value="">Choose the business…</option>
              {businesses.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            <input value={give.count} onChange={(e) => setGive((g) => ({ ...g, count: e.target.value.replace(/[^\d-]/g, "") }))} placeholder="How many" aria-label="How many SMS to give" className={`${inputClass} max-w-28`} data-testid="sms-give-count" />
            <button type="button" className={quietButton} disabled={busy || !give.tenantId || !Number(give.count)} data-testid="sms-give" onClick={() => void run({ action: "sms-give", tenantId: give.tenantId, count: Number(give.count) }, "Done.").then((ok) => ok && setGive({ tenantId: "", count: "" }))}>Give</button>
          </div>
          {holders.length > 0 && (
            <ul className="mt-4 max-h-56 divide-y divide-line-soft overflow-y-auto" data-testid="sms-holders">
              {holders.map((h) => (
                <li key={h.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <Link href={`/super-admin/businesses/${h.id}`} className="min-w-0 truncate font-semibold text-ink hover:underline">{h.name}</Link>
                  <span className="shrink-0 text-muted">{h.left.toLocaleString()} left of {h.added.toLocaleString()}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      {note && <p className="mt-3 text-sm font-semibold text-ink" role="status" data-testid="sell-note">{note}</p>}
    </Card>
  );
}
