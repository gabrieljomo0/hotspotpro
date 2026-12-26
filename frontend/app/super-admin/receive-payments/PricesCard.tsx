"use client";

// Receive payments → what businesses pay HotspotPro: the ways to pay (share of sales, flat fee per router),
// the SMS service and the one-time extras. A way to pay that is off is not shown to businesses at all.

import Link from "next/link";
import { useState, type ReactNode } from "react";

import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { currencyLabel, platformMoney } from "@/lib/platformMoney";
import { CONNECTIONS, type Connections, type ExtraKey } from "../connections";
import { Toggle } from "../Toggle";
import { Badge, Card, api, inputClass, primaryButton } from "../ui";

const EXTRA_TIPS: Record<ExtraKey, string> = {
  remote: "Opening a router's WinBox from anywhere. Remote access that already runs is left on.",
  balancing: "Load balancing and failover over two or more internet lines. New routers then start on one line. Routers already sharing lines keep running.",
  brand: "Changing or hiding “Powered by Great PJ Enterprise” on the login page. Not part of the free months.",
  wishes: "Texting greetings and offers to their own customers, and a wish on their own login page. Always premium: without a price here, only businesses on Pro or those you give it to can use it.",
};

function Field({ label, tip, unit, value, onChange, testId }: { label: string; tip?: ReactNode; unit: string; value: string; onChange: (v: string) => void; testId: string }) {
  return (
    <label className="block text-xs font-semibold text-ink-2">
      <span className="mb-1 flex items-center gap-1">{label}{tip && <InfoTip label={`About ${label}`}>{tip}</InfoTip>}</span>
      <span className="flex items-center gap-2">
        <input type="number" min={0} step="any" value={value} onChange={(e) => onChange(e.target.value)} className={`${inputClass} max-w-32`} data-testid={testId} />
        <span className="whitespace-nowrap font-normal text-muted">{unit}</span>
      </span>
    </label>
  );
}

export function PricesCard({ data, onSaved }: { data: Connections; onSaved: () => Promise<unknown> | void }) {
  const p = data.pricing;
  const saved = () => ({
    percentOn: p.percentOn, flatOn: p.flatOn, percentRate: String(p.percentRate), flatPrice: p.flatPriceSet ? String(p.flatPrice) : "",
    smsPercent: String(p.smsPercent), smsMonthly: p.smsMonthly ? String(p.smsMonthly) : "",
    remote: p.extras.remote ? String(p.extras.remote) : "", balancing: p.extras.balancing ? String(p.extras.balancing) : "", brand: p.extras.brand ? String(p.extras.brand) : "", wishes: p.extras.wishes ? String(p.extras.wishes) : "",
  });
  const [form, setForm] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const set = (patch: Partial<typeof form>) => { setForm((f) => ({ ...f, ...patch })); setNote(""); };
  const changed = JSON.stringify(form) !== JSON.stringify(saved());
  const money = currencyLabel(p.currency);

  async function save() {
    if (form.flatOn && !form.flatPrice) return setNote("Enter the flat price for one router, or switch the flat fee off.");
    setBusy(true);
    setNote("");
    try {
      await api(CONNECTIONS, {
        method: "POST",
        body: JSON.stringify({
          action: "pricing", percentOn: form.percentOn, flatOn: form.flatOn, percentRate: form.percentRate, smsPercent: form.smsPercent, smsMonthly: form.smsMonthly,
          ...(form.flatPrice ? { flatPrice: Number(form.flatPrice) } : {}), extras: { remote: form.remote, balancing: form.balancing, brand: form.brand, wishes: form.wishes },
        }),
      });
      await onSaved();
      setNote("Saved.");
    } catch (e) {
      setNote((e as Error).message);
    }
    setBusy(false);
  }

  return (
    <Card
      title="What businesses pay you"
      action={<span data-testid="charging-state"><Badge tone={data.charging ? "green" : "grey"}>{data.charging ? "Charging businesses" : "Free for every business"}</Badge></span>}
    >
      <div className="space-y-5">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-line p-4" data-testid="way-percent">
            <div className="mb-3 flex items-center justify-between gap-3">
              <span className="flex items-center gap-1 text-sm font-bold text-ink">
                Share of sales
                <InfoTip label="About the share of sales">
                  Every 30 days a business pays this share of the vouchers it sold. No sales, nothing to pay. It works for businesses that sell in {p.currency}; one selling in another currency is
                  charged only on the flat fee.
                </InfoTip>
              </span>
              <Toggle on={form.percentOn} onChange={(percentOn) => set({ percentOn })} label="Share of sales" testId="percent-on" />
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-3">
              <Field label="Share" unit="% of sales" value={form.percentRate} onChange={(percentRate) => set({ percentRate })} testId="percent-rate" />
              <Field label="SMS service" tip="Added for the days a business has SMS switched on. 0 = SMS is free." unit="% of sales" value={form.smsPercent} onChange={(smsPercent) => set({ smsPercent })} testId="sms-percent" />
            </div>
          </div>
          <div className="rounded-xl border border-line p-4" data-testid="way-flat">
            <div className="mb-3 flex items-center justify-between gap-3">
              <span className="flex items-center gap-1 text-sm font-bold text-ink">
                Flat fee
                <InfoTip label="About the flat fee">
                  Paid ahead, for each router. While this is off, businesses do not see it at all. A router added in the middle of a paid period is charged for its days on the next bill.
                </InfoTip>
              </span>
              <Toggle on={form.flatOn} onChange={(flatOn) => set({ flatOn })} label="Flat fee" testId="flat-on" />
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-3">
              <Field label="One router" unit={`${money} a month`} value={form.flatPrice} onChange={(flatPrice) => set({ flatPrice })} testId="flat-price" />
              <Field label="SMS service" tip="Added while a business has SMS switched on. Empty = SMS is free." unit={`${money} a month`} value={form.smsMonthly} onChange={(smsMonthly) => set({ smsMonthly })} testId="sms-monthly" />
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-line p-4">
          <p className="mb-3 flex items-center gap-1 text-sm font-bold text-ink">
            One-time extras
            <InfoTip label="About the extras">Paid once on either plan, then the business keeps it for all its routers. Leave a price empty and that extra is not sold: it works as it does today.</InfoTip>
          </p>
          <div className="flex flex-wrap gap-x-8 gap-y-3">
            {p.extraNames.map((e) => (
              <Field key={e.key} label={e.label} tip={EXTRA_TIPS[e.key]} unit={`${money} once`} value={form[e.key]} onChange={(v) => set({ [e.key]: v })} testId={`extra-${e.key}`} />
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button type="button" disabled={busy || !changed} onClick={() => void save()} className={primaryButton} data-testid="prices-save">{busy ? "Saving…" : "Save prices"}</button>
          {note && <p className="text-sm font-semibold text-ink" role="status" data-testid="prices-note">{note}</p>}
          <p className="ml-auto text-sm text-ink-2">
            {data.charging ? (data.paystack.connected ? "Businesses pay this now." : "Connect Paystack above: until then nobody can pay you.") : "Nobody is asked to pay yet."}{" "}
            <Link href="/super-admin/website" className="font-semibold text-ink underline">{data.charging ? "Change" : "Switch charging on"}</Link>
          </p>
        </div>
        {form.flatOn && form.flatPrice && <p className="text-xs text-muted">Example: a business with 3 routers pays {platformMoney(3 * Number(form.flatPrice), 2, p.currency)} a month.</p>}
      </div>
    </Card>
  );
}
