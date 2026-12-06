"use client";

// Referrals: the owner shares their code or link; businesses that sign up with it earn the owner a
// share of their subscription payments for the first months. Earnings can be withdrawn to mobile money.

import { useEffect, useState } from "react";
import {
  BadgePercent,
  Check,
  ChevronDown,
  Copy,
  Gift,
  Link2,
  Search,
  ShieldCheck,
  TrendingUp,
  UserCheck,
  Users,
  Wallet,
  X,
} from "lucide-react";

import { BackLink } from "@/components/dashboard/shared/BackLink";
import { sym } from "@/components/dashboard/shared/currency";
import { isClientView, useMe } from "@/components/dashboard/shared/useMe";

type Withdrawal = { id: string; at: string; amount: number; method: string; account: string; accountName: string; status: "pending" | "paid" | "rejected"; note?: string; settledAt?: string };
type Summary = {
  code: string;
  rate: number;
  months: number;
  minWithdrawal: number;
  totalReferrals: number;
  activeReferrals: number;
  totalEarned: number;
  thisMonth: number;
  available: number;
  pending: number;
  referrals: Array<{ name: string; joinedAt: string; earningUntil: string; active: boolean; earned: number }>;
  earnings: Array<{ id: string; at: string; fromName: string; months: number; paid: number; commission: number }>;
  withdrawals: Withdrawal[];
};

const money = (v: number) => `${sym()} ${v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const date = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

export default function ReferralsPage() {
  const me = useMe();
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState("");
  const [withdrawOpen, setWithdrawOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/business/referrals", { cache: "no-store" })
      .then(async (r) => ({ ok: r.ok, body: await r.json().catch(() => ({})) }))
      .catch(() => ({ ok: false, body: {} as { message?: string } }))
      .then(({ ok, body }) => {
        if (cancelled) return;
        if (ok) setData(body as Summary);
        else setError((body as { message?: string }).message ?? "Could not load your referrals.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (me && (me.staff || isClientView(me))) {
    return (
      <section className="w-full">
        <BackLink />
        <p className="rounded-2xl border border-[#e6e6e6] bg-white p-6 text-sm text-[#737373]">Referrals are only for the business owner.</p>
      </section>
    );
  }

  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const link = data ? `${origin}/login?mode=register&ref=${data.code}` : "";
  const pending = data?.withdrawals.some((w) => w.status === "pending") ?? false;
  const canWithdraw = !!data && data.available >= data.minWithdrawal && !pending;

  return (
    <section className="w-full">
      <BackLink />
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="mb-1 text-3xl font-bold tracking-tight md:text-4xl">Referrals</h2>
          <p className="max-w-2xl text-sm text-[#737373] md:text-base">Invite other hotspot businesses to HotspotPro and earn from their subscriptions.</p>
        </div>
        <button
          type="button"
          data-testid="withdraw-open"
          onClick={() => setWithdrawOpen(true)}
          disabled={!canWithdraw}
          title={
            !data ? "" : pending ? "You already have a withdrawal waiting." : data.available < data.minWithdrawal ? `You can withdraw once you have ${money(data.minWithdrawal)}.` : ""
          }
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Wallet size={16} />
          Withdraw Earnings
        </button>
      </div>

      {error && <p className="mb-4 rounded-xl border border-red-200 bg-white px-4 py-3 text-sm text-red-700">{error}</p>}

      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5" data-testid="referral-stats">
        <Stat icon={<Users size={18} />} label="Total Referrals" value={data ? String(data.totalReferrals) : "—"} hint="Businesses you referred" />
        <Stat icon={<UserCheck size={18} />} label="Active Referrals" value={data ? String(data.activeReferrals) : "—"} hint={`Earning commission (${data?.months ?? 6} months)`} />
        <Stat icon={<BadgePercent size={18} />} label="Commission Rate" value={data ? `${data.rate}%` : "—"} hint="On referral payments" />
        <Stat icon={<Wallet size={18} />} label="Available Balance" value={data ? money(data.available) : "—"} hint={data ? `This month: ${money(data.thisMonth)}` : ""} accent testId="referral-available" />
        <Stat icon={<TrendingUp size={18} />} label="Total Earned" value={data ? money(data.totalEarned) : "—"} hint={data?.pending ? `${money(data.pending)} waiting to be paid` : "All-time earnings"} />
      </div>

      <article className="mb-5 overflow-hidden rounded-2xl border border-blue-200 bg-white">
        <div className="flex items-start gap-3 border-b border-blue-100 bg-gradient-to-r from-blue-50 to-white px-5 py-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white">
            <Gift size={20} />
          </span>
          <div>
            <h3 className="text-base font-bold">Your Referral Program</h3>
            <p className="mt-0.5 text-sm text-[#525252]">
              Share your referral link and earn <strong>{data?.rate ?? 20}% commission</strong> on every subscription payment from your referrals for{" "}
              {data?.months ?? 6} months!
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 p-5 md:grid-cols-[1fr_2fr]">
          <CopyBox label="Your referral code" value={data?.code ?? ""} testId="referral-code" mono large />
          <CopyBox label="Your referral link" value={link} testId="referral-link" icon={<Link2 size={14} />} />
        </div>
      </article>

      {data && data.referrals.length > 0 && (
        <article className="mb-5 overflow-hidden rounded-2xl border border-[#e6e6e6] bg-white">
          <div className="border-b border-[#e6e6e6] px-5 py-4">
            <h3 className="text-base font-bold">Businesses You Referred</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm" data-testid="referred-table">
              <thead className="text-xs text-[#737373]">
                <tr>
                  <th className="px-5 py-3 font-semibold">Business</th>
                  <th className="px-5 py-3 font-semibold">Joined</th>
                  <th className="px-5 py-3 font-semibold">Earning until</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 text-right font-semibold">You earned</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f4f4f4]">
                {data.referrals.map((r, i) => (
                  <tr key={`${r.name}-${i}`}>
                    <td className="px-5 py-3 font-semibold text-[#1a1a1a]">{r.name}</td>
                    <td className="px-5 py-3 text-[#525252]">{date(r.joinedAt)}</td>
                    <td className="px-5 py-3 text-[#525252]">{date(r.earningUntil)}</td>
                    <td className="px-5 py-3">
                      <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${r.active ? "bg-emerald-100 text-emerald-700" : "bg-[#f4f4f4] text-[#737373]"}`}>
                        {r.active ? "Earning" : "Ended"}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right font-bold text-[#1a1a1a]">{money(r.earned)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>
      )}

      <div className="mb-5 space-y-3">
        <Accordion title="How It Works" subtitle="Three steps from sharing to getting paid." defaultOpen>
          <ol className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {[
              ["Share your link", "Send your referral link or code to other hotspot owners and Wi-Fi businesses."],
              ["They sign up", `When they create their HotspotPro account with your link, they are linked to you for ${data?.months ?? 6} months.`],
              ["You earn", `Every time they pay for their subscription in that time, ${data?.rate ?? 20}% goes to your balance. Withdraw it to mobile money.`],
            ].map(([title, text], i) => (
              <li key={title} className="rounded-xl border border-[#e6e6e6] p-4">
                <span className="mb-2 flex h-7 w-7 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white">{i + 1}</span>
                <p className="font-bold text-[#1a1a1a]">{title}</p>
                <p className="mt-1 text-sm text-[#525252]">{text}</p>
              </li>
            ))}
          </ol>
        </Accordion>
        <Accordion title="Referral Terms" subtitle="Please follow these rules to keep your commissions valid.">
          <ul className="space-y-2 text-sm text-[#525252]">
            {[
              "The business must sign up with your link or code. Referrals cannot be added afterwards.",
              "You cannot refer your own business or another account you own.",
              `Commission is paid on subscription payments made in the first ${data?.months ?? 6} months after the referred business signs up.`,
              `The smallest withdrawal is ${money(data?.minWithdrawal ?? 20)}, and you can have one withdrawal waiting at a time.`,
              "Withdrawals are checked and paid by HotspotPro, usually within a few working days.",
              "Fake sign-ups, spam or misleading promotion cancel the commissions they earned.",
            ].map((t) => (
              <li key={t} className="flex gap-2">
                <ShieldCheck size={16} className="mt-0.5 shrink-0 text-blue-600" />
                {t}
              </li>
            ))}
          </ul>
        </Accordion>
      </div>

      <WithdrawalHistory withdrawals={data?.withdrawals ?? []} />

      {withdrawOpen && data && (
        <WithdrawModal
          summary={data}
          onClose={() => setWithdrawOpen(false)}
          onDone={(next) => {
            setData(next);
            setWithdrawOpen(false);
          }}
        />
      )}
    </section>
  );
}

function Stat({ icon, label, value, hint, accent, testId }: { icon: React.ReactNode; label: string; value: string; hint: string; accent?: boolean; testId?: string }) {
  return (
    <div data-testid={testId} className={`rounded-2xl border p-4 ${accent ? "border-emerald-300 bg-emerald-50" : "border-blue-200 bg-white"}`}>
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-[#737373]">{label}</p>
        <span className={accent ? "text-emerald-600" : "text-blue-600"}>{icon}</span>
      </div>
      <p className="mt-2 text-2xl font-bold text-[#1a1a1a]">{value}</p>
      <p className="mt-0.5 text-xs text-[#737373]">{hint}</p>
    </div>
  );
}

function CopyBox({ label, value, testId, mono, large, icon }: { label: string; value: string; testId: string; mono?: boolean; large?: boolean; icon?: React.ReactNode }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    if (!value) return;
    await navigator.clipboard?.writeText(value).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }
  return (
    <div>
      <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#737373]">
        {icon}
        {label}
      </p>
      <div className="flex items-center gap-2 rounded-xl border border-[#e6e6e6] bg-[#fafafa] p-1.5 pl-3">
        <span data-testid={testId} className={`min-w-0 flex-1 truncate text-[#1a1a1a] ${mono ? "font-mono tracking-widest" : ""} ${large ? "text-lg font-bold" : "text-sm"}`}>
          {value || "…"}
        </span>
        <button
          type="button"
          onClick={copy}
          aria-label={`Copy ${label.toLowerCase()}`}
          className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-3 py-2 text-xs font-bold ${copied ? "bg-emerald-500 text-white" : "bg-white text-[#1a1a1a] shadow-sm hover:bg-[#f4f4f4]"}`}
        >
          {copied ? <Check size={14} /> : <Copy size={14} />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}

function Accordion({ title, subtitle, defaultOpen, children }: { title: string; subtitle: string; defaultOpen?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(!!defaultOpen);
  return (
    <article className="overflow-hidden rounded-2xl border border-[#e6e6e6] bg-white">
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left" aria-expanded={open}>
        <span>
          <span className="block text-base font-bold text-[#1a1a1a]">{title}</span>
          <span className="block text-xs text-[#737373]">{subtitle}</span>
        </span>
        <ChevronDown size={18} className={`shrink-0 text-[#737373] transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <div className="border-t border-[#f0f0f0] px-5 py-4">{children}</div>}
    </article>
  );
}

const STATUS_STYLE: Record<Withdrawal["status"], string> = {
  pending: "bg-amber-100 text-amber-800",
  paid: "bg-emerald-100 text-emerald-700",
  rejected: "bg-red-100 text-red-700",
};
const STATUS_LABEL: Record<Withdrawal["status"], string> = { pending: "Waiting", paid: "Paid", rejected: "Rejected" };

function WithdrawalHistory({ withdrawals }: { withdrawals: Withdrawal[] }) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const rows = withdrawals.filter(
    (w) => !q || [w.method, w.account, w.accountName, STATUS_LABEL[w.status], String(w.amount), date(w.at)].some((x) => x.toLowerCase().includes(q)),
  );
  return (
    <article className="overflow-hidden rounded-2xl border border-[#e6e6e6] bg-white" data-testid="withdrawal-history">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e6e6e6] px-5 py-4">
        <h3 className="text-base font-bold">Withdrawal History</h3>
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#a3a3a3]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search"
            className="h-10 w-56 rounded-lg border border-[#e6e6e6] bg-white pl-8 pr-3 text-sm outline-none focus:border-[#1a1a1a]"
          />
        </div>
      </div>
      {withdrawals.length === 0 ? (
        <div className="flex flex-col items-center px-5 py-12 text-center">
          <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#f4f4f4] text-[#a3a3a3]">
            <Wallet size={22} />
          </span>
          <p className="font-bold text-[#1a1a1a]">No withdrawals yet</p>
          <p className="mt-1 max-w-sm text-sm text-[#737373]">Request your first withdrawal when you have enough referral earnings.</p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-[#737373]">
              <tr>
                <th className="px-5 py-3 font-semibold">Date</th>
                <th className="px-5 py-3 font-semibold">Amount</th>
                <th className="px-5 py-3 font-semibold">Paid to</th>
                <th className="px-5 py-3 font-semibold">Status</th>
                <th className="px-5 py-3 font-semibold">Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f4f4f4]">
              {rows.map((w) => (
                <tr key={w.id}>
                  <td className="px-5 py-3 text-[#525252]">{date(w.at)}</td>
                  <td className="px-5 py-3 font-bold text-[#1a1a1a]">{money(w.amount)}</td>
                  <td className="px-5 py-3 text-[#525252]">
                    {w.method} · {w.account}
                    <span className="block text-xs text-[#a3a3a3]">{w.accountName}</span>
                  </td>
                  <td className="px-5 py-3">
                    <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${STATUS_STYLE[w.status]}`}>{STATUS_LABEL[w.status]}</span>
                  </td>
                  <td className="px-5 py-3 text-xs text-[#737373]">{w.note ?? (w.settledAt ? date(w.settledAt) : "—")}</td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-sm text-[#737373]">No withdrawals match your search.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </article>
  );
}

const METHODS = ["MTN Mobile Money", "Telecel Cash", "AirtelTigo Money"];

function WithdrawModal({ summary, onClose, onDone }: { summary: Summary; onClose: () => void; onDone: (next: Summary) => void }) {
  const [amount, setAmount] = useState(String(summary.available));
  const [method, setMethod] = useState(METHODS[0]);
  const [account, setAccount] = useState("");
  const [accountName, setAccountName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = await fetch("/api/business/referrals/withdraw", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amount: Number(amount), method, account, accountName }),
    }).catch(() => null);
    const body = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (!r?.ok) return setError(body.message ?? "Could not send the request.");
    onDone(body.summary as Summary);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
      <form onSubmit={submit} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl" data-testid="withdraw-modal">
        <div className="mb-4 flex items-start justify-between">
          <div>
            <h3 className="text-lg font-bold">Withdraw Earnings</h3>
            <p className="text-sm text-[#737373]">Available: {money(summary.available)}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1 text-[#737373] hover:bg-[#f4f4f4]">
            <X size={18} />
          </button>
        </div>
        <label className="mb-3 block text-sm font-semibold text-[#525252]">
          Amount ({sym()})
          <input type="number" min={summary.minWithdrawal} max={summary.available} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)}
            className="mt-1 h-11 w-full rounded-xl border border-[#e6e6e6] px-3 text-sm outline-none focus:border-[#1a1a1a]" />
          <span className="mt-1 block text-xs font-normal text-[#a3a3a3]">At least {money(summary.minWithdrawal)}.</span>
        </label>
        <label className="mb-3 block text-sm font-semibold text-[#525252]">
          Pay to
          <select value={method} onChange={(e) => setMethod(e.target.value)} className="mt-1 h-11 w-full rounded-xl border border-[#e6e6e6] bg-white px-3 text-sm outline-none focus:border-[#1a1a1a]">
            {METHODS.map((m) => <option key={m}>{m}</option>)}
          </select>
        </label>
        <label className="mb-3 block text-sm font-semibold text-[#525252]">
          Mobile money number
          <input value={account} onChange={(e) => setAccount(e.target.value)} inputMode="tel" placeholder="055 123 4567"
            className="mt-1 h-11 w-full rounded-xl border border-[#e6e6e6] px-3 text-sm outline-none focus:border-[#1a1a1a]" />
        </label>
        <label className="mb-4 block text-sm font-semibold text-[#525252]">
          Name on the account
          <input value={accountName} onChange={(e) => setAccountName(e.target.value)}
            className="mt-1 h-11 w-full rounded-xl border border-[#e6e6e6] px-3 text-sm outline-none focus:border-[#1a1a1a]" />
        </label>
        {error && <p className="mb-3 text-sm font-semibold text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-[#e6e6e6] px-4 py-2.5 text-sm font-bold text-[#525252]">Cancel</button>
          <button type="submit" disabled={busy} className="rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-600 disabled:opacity-50">
            {busy ? "Sending…" : "Request withdrawal"}
          </button>
        </div>
      </form>
    </div>
  );
}
