"use client";

// Super admin -> Receive payments. The platform's own Paystack account: subscriptions, courses, shop orders,
// site blocking and ISP bills are paid into it. Shop buyers can also send money to the shop's own MoMo or bank (ShopPayCard). The key goes to the server and is never shown again.

import { confirmThen } from "@/components/dashboard/shared/askConfirm";
import { useState } from "react";
import { Check, Copy } from "lucide-react";

import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { PasswordInput } from "@/components/shared/PasswordInput";
import { dateTimeText } from "@/lib/dates";
import { CONNECTIONS, type Connections } from "../connections";
import { PayAccountsCard } from "./PayAccountsCard";
import { PricesCard } from "./PricesCard";
import { ShopPayCard } from "./ShopPayCard";
import { Badge, Card, Loading, PageInfo, api, dangerButton, inputClass, primaryButton, quietButton, useApi } from "../ui";

export default function ReceivePaymentsPage() {
  const { data, error, reload } = useApi<Connections>(CONNECTIONS, 0);
  const [key, setKey] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ at: "key"; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [changing, setChanging] = useState(false);

  async function post(at: "key", body: Record<string, unknown>, done: string) {
    setBusy(true);
    setNote(null);
    try {
      await api(CONNECTIONS, { method: "POST", body: JSON.stringify(body) });
      setNote({ at, text: done });
      setKey("");
      setPassword("");
      setChanging(false);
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
        sends it on to the bank or Mobile Money account you set there. Under Where the money goes you can add more numbers and bank accounts and choose one for each kind of money. Voucher sales are separate: they go to each business&apos;s own account.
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
                  onClick={() => confirmThen("Disconnect this Paystack account? Nobody can pay you online until you connect one again.", "Disconnect", () => post("key", { action: "paystack-remove", password }, "Disconnected."))}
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

      <PayAccountsCard pay={data.payAccounts} onSaved={reload} />
      <ShopPayCard data={data} onSaved={reload} />
      <PricesCard data={data} onSaved={reload} />
    </>
  );
}
