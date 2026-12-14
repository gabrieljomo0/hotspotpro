"use client";

// Settings -> Payments -> Agent payouts: let HotspotPro send agents their commission by Mobile Money,
// from your own Hubtel prepaid (disbursement) account. Uses the same Hubtel API ID / key as above.

import { useEffect, useState } from "react";
import { Copy, Send } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";

type Status = { ready: boolean; test: boolean; reason?: string; serverIp?: string };

export function AgentPayoutsCard() {
  const { paymentSettings, updatePaymentSettings } = useDashboard();
  const [account, setAccount] = useState<string | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const saved = paymentSettings.payoutAccountNumber ?? "";
  const value = account ?? saved;
  const on = !!paymentSettings.payoutsOn;

  useEffect(() => {
    let stop = false;
    void fetch("/api/payouts", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: Status | null) => !stop && setStatus(d));
    return () => {
      stop = true;
    };
  }, [saved, on]);

  return (
    <article className="mt-6 overflow-hidden rounded-2xl border border-line bg-surface" data-testid="agent-payouts-card">
      <div className="flex flex-wrap items-start gap-3 border-b border-line-soft px-5 py-4">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-soft text-ink"><Send size={18} /></span>
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-bold text-ink">Agent payouts by Mobile Money</h3>
          <p className="text-sm text-muted">HotspotPro sends agents their commission straight to their MoMo from your Hubtel payout account. Uses the Hubtel API ID and key above.</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label="Send agent payouts by Mobile Money"
          onClick={() => updatePaymentSettings({ payoutsOn: !on })}
          className={`relative h-6 w-11 shrink-0 rounded-full transition ${on ? "bg-emerald-600" : "bg-line-strong"}`}
          data-testid="payouts-switch"
        >
          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${on ? "left-[22px]" : "left-0.5"}`} />
        </button>
      </div>
      <div className="grid gap-5 px-5 py-4 lg:grid-cols-2">
        <div className="space-y-3">
          <label className="block text-sm font-semibold text-ink">
            Hubtel payout (prepaid) account number
            <div className="mt-1 flex gap-2">
              <input value={value} onChange={(e) => setAccount(e.target.value.replace(/\s/g, ""))} placeholder="e.g. 2017101" className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-focus" data-testid="payout-account" />
              <button type="button" disabled={account === null || account === saved} onClick={() => { updatePaymentSettings({ payoutAccountNumber: value }); setAccount(null); }} className="h-10 shrink-0 rounded-lg bg-primary px-4 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-40" data-testid="payout-account-save">
                Save
              </button>
            </div>
            <span className="mt-1 block text-xs font-normal text-muted">Not your collection account: Hubtel gives a separate prepaid account for sending money. Find it in your Hubtel dashboard under Account IDs.</span>
          </label>
          {status && (
            <p className={`rounded-lg px-3 py-2 text-sm ${status.ready && !status.test ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`} data-testid="payouts-status">
              {status.ready && !status.test ? "Ready: you can send payouts from Payments → Agent payments." : status.reason}
            </p>
          )}
        </div>
        <div className="rounded-xl bg-soft p-4 text-sm text-ink-2">
          <p className="mb-2 font-bold text-ink">Before your first payout</p>
          <ol className="list-decimal space-y-1.5 pl-5">
            <li>Ask Hubtel to open a <b>prepaid (disbursement) account</b> for Send Money, and put money in it. Each payout takes the amount plus Hubtel&apos;s small fee from it.</li>
            <li>
              Ask Hubtel to allow our server&apos;s address:{" "}
              {status?.serverIp ? (
                <button type="button" onClick={() => void navigator.clipboard?.writeText(status.serverIp ?? "")} className="inline-flex items-center gap-1 rounded bg-surface px-1.5 font-mono text-xs font-bold text-ink ring-1 ring-line" title="Copy">
                  {status.serverIp} <Copy size={11} />
                </button>
              ) : (
                "(shown here once loaded)"
              )}
              . Without it Hubtel refuses payouts.
            </li>
            <li>Save the payout account number here and switch this on.</li>
          </ol>
        </div>
      </div>
    </article>
  );
}
