"use client";

// Super admin -> Receive payments. The platform's own Paystack account: subscriptions, courses, shop orders,
// site blocking and ISP bills are paid into it. The key goes to the server and is never shown again.

import Link from "next/link";
import { useState } from "react";
import { Check, Copy } from "lucide-react";

import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { PasswordInput } from "@/components/shared/PasswordInput";
import { dateTimeText } from "@/lib/dates";
import { platformMoney } from "@/lib/platformMoney";
import { CONNECTIONS, type Connections } from "../connections";
import { Badge, Card, Loading, PageInfo, api, dangerButton, inputClass, primaryButton, quietButton, useApi } from "../ui";

export default function ReceivePaymentsPage() {
  const { data, error, reload } = useApi<Connections>(CONNECTIONS, 0);
  const [key, setKey] = useState("");
  const [password, setPassword] = useState("");
  const [price, setPrice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ at: "key" | "price"; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [changing, setChanging] = useState(false);

  async function post(at: "key" | "price", body: Record<string, unknown>, done: string) {
    setBusy(true);
    setNote(null);
    try {
      await api(CONNECTIONS, { method: "POST", body: JSON.stringify(body) });
      setNote({ at, text: done });
      setKey("");
      setPassword("");
      setChanging(false);
      setPrice(null);
      await reload();
    } catch (e) {
      setNote({ at, text: (e as Error).message });
    }
    setBusy(false);
  }

  if (!data) return <Loading error={error} />;
  const p = data.paystack;
  const webhook = `${window.location.origin}/api/billing/paystack-webhook`;
  const showForm = !p.connected || changing;

  return (
    <>
      <PageInfo>
        Connect your own Paystack account. Everything people pay HotspotPro (subscriptions, courses, shop orders, site blocking, ISP bills) goes into it, and Paystack
        sends it on to the bank or Mobile Money account you set there. Voucher sales are separate: they go to each business&apos;s own account.
      </PageInfo>

      <Card title="Your Paystack account" action={<Badge tone={p.connected ? "green" : "amber"}>{p.connected ? "Connected" : "Not connected"}</Badge>}>
        <div className="space-y-4">
          {p.connected && (
            <div className="flex flex-wrap items-center gap-3 text-sm text-ink-2" data-testid="paystack-info">
              <span>
                {p.source === "server" ? "The key is set on the server." : <>Key ending <b className="font-mono text-ink">{p.last4}</b>{p.at ? `, saved ${dateTimeText(p.at)}` : ""}</>}
              </span>
              {!p.live && <Badge tone="amber">Test key: no real money</Badge>}
              {!changing && <button type="button" className={`ml-auto ${quietButton}`} onClick={() => setChanging(true)}>Change account</button>}
            </div>
          )}
          {showForm && (
            <form
              className="grid items-end gap-3 md:grid-cols-[2fr_1fr_auto]"
              onSubmit={(e) => {
                e.preventDefault();
                void post("key", { action: "paystack", secretKey: key, password }, "Connected. Payments now go to this Paystack account.");
              }}
            >
              <label className="block text-xs font-semibold text-ink-2">
                <span className="mb-1 flex items-center gap-1">
                  Paystack secret key
                  <InfoTip label="Where to find the key">
                    Sign in at dashboard.paystack.com, open Settings, then API Keys &amp; Webhooks, and copy the live secret key. It starts with sk_live_. Paste it only here, never
                    in a chat or message.
                  </InfoTip>
                </span>
                <PasswordInput value={key} onChange={(e) => setKey(e.target.value)} autoComplete="new-password" placeholder="sk_live_…" className={inputClass} data-testid="paystack-key" />
              </label>
              <label className="block text-xs font-semibold text-ink-2">
                <span className="mb-1 block">Your sign-in password</span>
                <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" className={inputClass} data-testid="paystack-password" />
              </label>
              <button type="submit" disabled={busy || !key.trim() || !password} className={primaryButton} data-testid="paystack-save">{busy ? "Checking…" : "Connect"}</button>
            </form>
          )}
          {changing && (
            <div className="flex flex-wrap gap-2">
              <button type="button" className={quietButton} onClick={() => setChanging(false)}>Cancel</button>
              {p.source === "saved" && (
                <button
                  type="button"
                  disabled={busy || !password}
                  title={password ? undefined : "Type your password first"}
                  className={dangerButton}
                  onClick={() => window.confirm("Disconnect this Paystack account? Nobody can pay you online until you connect one again.") && void post("key", { action: "paystack-remove", password }, "Disconnected.")}
                >
                  Disconnect
                </button>
              )}
            </div>
          )}
          {note?.at === "key" && <p className="text-sm font-semibold text-ink" role="status" data-testid="paystack-note">{note.text}</p>}
          <div className="border-t border-line-soft pt-4">
            <p className="mb-1 flex items-center gap-1 text-xs font-semibold text-ink-2">
              Webhook address
              <InfoTip label="What the webhook is for">
                In Paystack, on the same API Keys &amp; Webhooks page, paste this as the live webhook URL. Paystack then tells HotspotPro about a payment even if the payer closes the
                page. One Paystack account holds one webhook: if yours is already used for your own hotspot&apos;s voucher sales, leave that one there. Payments here are also
                checked when the payer comes back to the page.
              </InfoTip>
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <code className="min-w-0 break-all rounded-lg bg-soft px-3 py-2 text-xs text-ink">{webhook}</code>
              <button
                type="button"
                className={`inline-flex items-center gap-1.5 ${quietButton}`}
                onClick={() => void navigator.clipboard?.writeText(webhook).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => undefined)}
              >
                {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "Copied" : "Copy"}
              </button>
            </div>
          </div>
        </div>
      </Card>

      <Card title="Subscription price">
        <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void post("price", { action: "price", monthly: Number(price) }, "Price saved.");
            }}
          >
            <label className="block text-xs font-semibold text-ink-2">
              One month ({data.price.currency})
              <input type="number" min={0.5} step="any" value={price ?? data.price.monthly} onChange={(e) => setPrice(e.target.value)} className={`${inputClass} mt-1 max-w-36`} data-testid="monthly-price" />
            </label>
            <button type="submit" disabled={busy || price === null || !(Number(price) >= 0.5)} className={`whitespace-nowrap ${primaryButton}`} data-testid="price-save">Save price</button>
          </form>
          <div className="text-sm text-ink-2" data-testid="charging-state">
            <Badge tone={data.charging ? "green" : "grey"}>{data.charging ? "Charging businesses" : "Free for every business"}</Badge>{" "}
            {data.charging ? `Each business pays ${platformMoney(data.price.monthly, 2, data.price.currency)} a month.` : "Nobody is asked to pay yet."}{" "}
            <Link href="/super-admin/website" className="font-semibold text-ink underline">{data.charging ? "Change" : "Switch charging on"}</Link>
          </div>
        </div>
        {note?.at === "price" && <p className="mt-3 text-sm font-semibold text-ink" role="status">{note.text}</p>}
      </Card>
    </>
  );
}
