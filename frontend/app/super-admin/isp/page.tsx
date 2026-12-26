"use client";

// Super admin → ISP subscriptions. People and businesses pay their Starlink (or other internet) bill
// through HotspotPro: here you switch it on, set the fee, see every subscription and, for each payment,
// pay the provider and mark it "Paid to Starlink" (the customer gets a text). Starlink has no way for
// another system to pay a customer's bill, so that step is yours.

import { confirmThen } from "@/components/dashboard/shared/askConfirm";
import { Fragment, useState } from "react";
import Link from "next/link";
import { Check, Copy, Plus, Trash2 } from "lucide-react";

import { Badge, Card, Loading, PageInfo, Stat, Table, Td, ago, api, inputClass, primaryButton, quietButton, useApi } from "../ui";
import { platformMoney, usePlatformCurrency } from "@/lib/platformMoney";
import { dayText } from "@/lib/dates";

type Payment = { reference: string; at: string; months: number; bill: number; fee: number; total: number; channel: string; auto: boolean; forwardedAt?: string; forwardedBy?: string; forwardNote?: string };
type Sub = {
  id: string; provider: string; accountNumber: string; accountEmail: string; label: string; name: string; phone: string; email: string;
  monthlyBill: number; paidUntil: string; daysLeft: number; status: "paid" | "due" | "overdue"; autoRenew: boolean;
  method: { label: string; reusable: boolean } | null; tenantId: string | null; createdAt: string; allPayments: Payment[]; link: string;
};
type Settings = { on: boolean; landing: boolean; feePercent: number; providers: { id: string; name: string }[] };
type Data = { settings: Settings; payOnline: boolean; currency: string; subs: Sub[]; totals: { collected: number; fees: number; toForward: number; toForwardCount: number } };

const ghs = (n: number) => platformMoney(n);

export default function SuperIspPage() {
  usePlatformCurrency(); // re-render once the platform currency is known
  const { data, error, reload } = useApi<Data>("/api/super/isp", 30000);
  // The settings being edited; until the first change, the saved ones.
  const [draft, setS] = useState<Settings | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [copied, setCopied] = useState("");

  async function post(body: Record<string, unknown>, text: string) {
    try {
      const next = await api<Data>("/api/super/isp", { method: "POST", body: JSON.stringify(body) });
      setS(next.settings);
      setMessage({ ok: true, text });
      await reload();
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    }
  }

  if (!data) return <Loading error={error} />;
  const s = draft ?? data.settings;
  const waiting = data.subs.flatMap((sub) => sub.allPayments.filter((p) => !p.forwardedAt).map((p) => ({ sub, p })));

  return (
    <>
      <PageInfo>
        People pay their Starlink bill here with MoMo or a card, plus your fee. For each payment, pay Starlink yourself (in the customer&apos;s Starlink
        account, or as they agreed), then press Paid to Starlink. The customer gets a text. Reminders go out by text 7, 3 and 1 days before each bill, on the day,
        and every day for 14 days after, from 8:00 to 20:00. Automatic renewal charges a saved card or wallet 2 days before.
      </PageInfo>
      {message && <p className={`mb-3 rounded-lg px-3 py-2 text-sm ${message.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>{message.text}</p>}

      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Stat label="Collected" value={ghs(data.totals.collected)} />
        <Stat label="Your fees" value={ghs(data.totals.fees)} />
        <Stat label="To pay to Starlink" value={ghs(data.totals.toForward)} hint={`${data.totals.toForwardCount} payment${data.totals.toForwardCount === 1 ? "" : "s"}`} />
        <Stat label="Subscriptions" value={data.subs.length} />
      </div>

      <Card title="Settings">
        <div className="grid gap-4 md:grid-cols-[1fr_1fr_160px]">
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" checked={s.on} onChange={(e) => setS({ ...s, on: e.target.checked })} className="mt-0.5 h-5 w-5" data-testid="isp-on" />
            <span><span className="block font-semibold">Take ISP payments</span><span className="text-muted">On /isp and, once released under New features, in business dashboards.</span></span>
          </label>
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" checked={s.landing} onChange={(e) => setS({ ...s, landing: e.target.checked })} className="mt-0.5 h-5 w-5" data-testid="isp-landing" />
            <span><span className="block font-semibold">Show on the landing page</span><span className="text-muted">A menu item and a section.</span></span>
          </label>
          <label className="text-sm font-semibold">Your fee (%)
            <input type="number" min={0} max={20} step="0.1" className={`${inputClass} mt-1`} value={s.feePercent} onChange={(e) => setS({ ...s, feePercent: Number(e.target.value) })} data-testid="isp-fee" />
          </label>
        </div>
        <div className="mt-4">
          <p className="text-sm font-semibold">Providers</p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            {s.providers.map((p, i) => (
              <span key={i} className="flex items-center gap-1 rounded-lg border border-line px-2 py-1">
                <input value={p.name} onChange={(e) => setS({ ...s, providers: s.providers.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} className="w-32 bg-transparent text-sm outline-none" aria-label="Provider name" />
                {s.providers.length > 1 && <button type="button" aria-label={`Remove ${p.name}`} onClick={() => confirmThen(`Remove ${p.name || "this provider"}? It is gone once you save.`, "Remove", () => setS({ ...s, providers: s.providers.filter((_, j) => j !== i) }))} className="text-muted"><Trash2 size={13} /></button>}
              </span>
            ))}
            <button type="button" onClick={() => setS({ ...s, providers: [...s.providers, { id: "", name: "" }] })} className={`${quietButton} inline-flex items-center gap-1`}><Plus size={14} /> Add provider</button>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="button" className={primaryButton} onClick={() => void post({ action: "settings", ...s }, "Saved.")} data-testid="isp-save-settings">Save</button>
          <Badge tone={data.settings.on ? "green" : "grey"}>{data.settings.on ? "Taking payments" : "Switched off"}</Badge>
          {!data.payOnline && <Badge tone="amber">Paystack is not set up on the server</Badge>}
          <Link href="/isp" target="_blank" className="text-sm font-semibold underline">Open /isp</Link>
        </div>
      </Card>

      <div className="h-4" />
      <Card title={`To pay to Starlink${waiting.length ? ` · ${waiting.length}` : ""}`} flush>
        <Table head={["Paid", "Customer", "Account", "Pay them", "Fee", ""]} empty={waiting.length ? undefined : "Nothing to pay right now."}>
          {waiting.map(({ sub, p }) => (
            <tr key={p.reference} data-testid="isp-forward-row">
              <Td><p className="font-semibold text-ink">{ghs(p.total)}</p><p className="text-xs text-faint">{ago(p.at)} · {p.channel || "Paystack"}{p.auto ? " · automatic" : ""}</p></Td>
              <Td><p className="font-semibold text-ink">{sub.name}</p><a href={`tel:${sub.phone}`} className="text-xs underline">{sub.phone}</a></Td>
              <Td><p className="font-mono text-sm">{sub.accountNumber}</p><p className="text-xs text-muted">{sub.provider}{sub.accountEmail ? ` · ${sub.accountEmail}` : ""}</p></Td>
              <Td className="font-bold text-ink">{ghs(p.bill)}<p className="text-xs font-normal text-muted">{p.months} month{p.months === 1 ? "" : "s"}</p></Td>
              <Td>{ghs(p.fee)}</Td>
              <Td>
                <button type="button" className={`${primaryButton} inline-flex items-center gap-1`} data-testid="isp-forwarded"
                  onClick={() => {
                    const note = window.prompt(`Paid ${ghs(p.bill)} to ${sub.provider} for ${sub.accountNumber}? Add the receipt number if you have one (optional):`, "");
                    if (note !== null) void post({ action: "forwarded", subId: sub.id, reference: p.reference, note }, `Marked paid. ${sub.name} gets a text.`);
                  }}>
                  <Check size={14} /> Paid to {sub.provider}
                </button>
              </Td>
            </tr>
          ))}
        </Table>
      </Card>

      <div className="h-4" />
      <Card title="Subscriptions" flush>
        <Table head={["Customer", "Account", "Monthly", "Next bill", "Renews", ""]} empty={data.subs.length ? undefined : "No one has added one yet."}>
          {data.subs.map((sub) => (
            <Fragment key={sub.id}>
              <tr data-testid="isp-sub-row">
                <Td><button type="button" className="font-semibold text-ink hover:underline" onClick={() => setOpen(open === sub.id ? null : sub.id)}>{sub.name}</button><p className="text-xs text-muted">{sub.phone}{sub.tenantId ? " · business" : ""}</p></Td>
                <Td><p className="font-mono text-sm">{sub.accountNumber}</p><p className="text-xs text-muted">{sub.label || sub.provider}</p></Td>
                <Td>{ghs(sub.monthlyBill)}</Td>
                <Td>
                  <p>{sub.paidUntil}</p>
                  <Badge tone={sub.status === "overdue" ? "red" : sub.status === "due" ? "amber" : "green"}>
                    {sub.status === "overdue" ? `${-sub.daysLeft} days late` : sub.status === "due" ? `in ${sub.daysLeft} days` : "Paid"}
                  </Badge>
                </Td>
                <Td>{sub.autoRenew ? (sub.method?.reusable ? sub.method.label : "Wants it, nothing saved yet") : "No"}</Td>
                <Td>
                  <button type="button" aria-label="Copy their payment link" className="rounded-lg p-1.5 text-muted hover:bg-soft"
                    onClick={() => { void navigator.clipboard.writeText(sub.link); setCopied(sub.id); }}>
                    {copied === sub.id ? <Check size={15} /> : <Copy size={15} />}
                  </button>
                </Td>
              </tr>
              {open === sub.id && (
                <tr><td colSpan={6} className="bg-soft/60 px-4 py-3 text-sm">
                  {sub.allPayments.length ? sub.allPayments.map((p) => (
                    <p key={p.reference}>{dayText(p.at)} · {ghs(p.total)} ({ghs(p.bill)} + {ghs(p.fee)} fee) · {p.months} mo · {p.forwardedAt ? `paid to ${sub.provider} by ${p.forwardedBy}${p.forwardNote ? ` (${p.forwardNote})` : ""}` : "not paid on yet"} · {p.reference}</p>
                  )) : <p className="text-muted">No payments yet.</p>}
                </td></tr>
              )}
            </Fragment>
          ))}
        </Table>
      </Card>
    </>
  );
}
