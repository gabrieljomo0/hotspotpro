"use client";

// Settings → Payments (bottom): what the server needs from the outside world —
// the address Hubtel calls back, the RADIUS details routers use — plus the
// latest online payments. Reads /api/payments/info and /api/payments (admin).

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, RefreshCw } from "lucide-react";

type Info = {
  paymentMode: "hubtel" | "paystack" | "sandbox" | "off";
  hubtelCallbackUrl: string;
  radius: { enabled?: boolean; host: string; authPort: number; acctPort: number; secret: string };
};
type Payment = {
  id: string; status: "pending" | "paid" | "failed" | "expired"; amount: number; packageName: string;
  phone: string; gateway: string; voucherCode?: string; createdAt: string; failureReason?: string;
};

const MODE_TEXT: Record<Info["paymentMode"], string> = {
  hubtel: "Live — customers are charged through Hubtel.",
  paystack: "Live — customers are charged through your Paystack account.",
  sandbox: "Test mode — payments are pretend (no money moves). Fill in Hubtel details above and switch Sandbox mode off to go live.",
  off: "Off — customers can't pay online until Hubtel is set up.",
};

function CopyRow({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center justify-between gap-3 border-b border-line-soft py-3 last:border-0">
      <div className="min-w-0">
        <p className="text-xs font-semibold text-muted">{label}</p>
        <p className="mt-0.5 break-all font-mono text-sm text-ink">{value}</p>
      </div>
      <button
        type="button"
        onClick={() => {
          navigator.clipboard?.writeText(value).catch(() => undefined);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1500);
        }}
        className="flex shrink-0 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-xs font-bold text-ink-2 hover:bg-soft"
      >
        {copied ? <Check size={14} /> : <Copy size={14} />}
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

export function ServerConnectionPanel() {
  const [info, setInfo] = useState<Info | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const [a, b] = await Promise.all([fetch("/api/payments/info"), fetch("/api/payments?limit=10")]);
      if (!a.ok || !b.ok) throw new Error("not available");
      setInfo((await a.json()) as Info);
      setPayments(((await b.json()) as { payments: Payment[] }).payments);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (failed) {
    return (
      <section data-testid="server-panel" className="mt-6 rounded-2xl bg-surface p-6">
        <h3 className="text-base font-bold text-ink">Server connection</h3>
        <p className="mt-2 text-sm text-muted">Not available — start the HotspotPro server and sign in as admin to see the callback address, RADIUS details and recent payments.</p>
      </section>
    );
  }
  if (!info) return null;

  const badge = info.paymentMode === "hubtel" || info.paymentMode === "paystack" ? "bg-soft text-ink" : info.paymentMode === "sandbox" ? "bg-soft text-ink-2" : "bg-tint text-ink";

  return (
    <section data-testid="server-panel" className="mt-6 rounded-2xl bg-surface p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-bold text-ink">Server connection</h3>
        <span data-testid="pay-mode" className={`rounded-full px-3 py-1 text-xs font-bold ${badge}`}>
          {info.paymentMode === "hubtel" || info.paymentMode === "paystack" ? "Live payments" : info.paymentMode === "sandbox" ? "Test mode" : "Payments off"}
        </span>
      </div>
      <p className="mt-1 text-sm text-muted">{MODE_TEXT[info.paymentMode]}</p>

      <div className="mt-4">
        <CopyRow label="Hubtel callback address (sent with every payment automatically)" value={info.hubtelCallbackUrl} />
        <CopyRow
          label={info.radius.enabled ? "RADIUS server for routers (cloud vouchers)" : "RADIUS server (off — set HOTSPOTPRO_RADIUS=on on a UDP host)"}
          value={`${info.radius.host}  ·  auth UDP ${info.radius.authPort}  ·  accounting UDP ${info.radius.acctPort}`}
        />
        <CopyRow label="RADIUS shared secret (already in each router's setup script)" value={info.radius.secret} />
      </div>

      <div className="mt-6 flex items-center justify-between">
        <h4 className="text-sm font-bold text-ink">Latest online payments</h4>
        <button type="button" onClick={() => void load()} className="flex items-center gap-1.5 text-xs font-bold text-ink hover:text-ink">
          <RefreshCw size={13} /> Refresh
        </button>
      </div>
      {payments.length === 0 ? (
        <p className="mt-2 text-sm text-muted">No online payments yet.</p>
      ) : (
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-xs text-muted">
                <th className="py-2 pr-4 font-semibold">Reference</th>
                <th className="py-2 pr-4 font-semibold">Package</th>
                <th className="py-2 pr-4 font-semibold">Amount</th>
                <th className="py-2 pr-4 font-semibold">Status</th>
                <th className="py-2 font-semibold">Voucher</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id} data-testid="payment-row" className="border-t border-line-soft">
                  <td className="py-2 pr-4 font-mono text-xs text-ink-2">{p.id}</td>
                  <td className="py-2 pr-4 text-ink">{p.packageName}</td>
                  <td className="py-2 pr-4 text-ink">{p.amount.toFixed(2)}</td>
                  <td className="py-2 pr-4 font-semibold text-ink" title={p.failureReason}>{p.status}{p.gateway === "sandbox" ? " (test)" : ""}</td>
                  <td className="py-2 font-mono text-xs text-ink-2">{p.voucherCode ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
