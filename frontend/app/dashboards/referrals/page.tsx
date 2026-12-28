"use client";

// Referrals: the owner shares their code or link; businesses that sign up with it earn the owner a
// share of their subscription payments for the first months. Earnings can be withdrawn to mobile money.

import { useEffect, useState } from "react";
import {
  BadgePercent,
  Check,
  Copy,
  Gift,
  Link2,
  Search,
  TrendingUp,
  UserCheck,
  Users,
  Wallet,
  X,
} from "lucide-react";

import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { sym } from "@/components/dashboard/shared/currency";
import { useCountry } from "@/components/dashboard/shared/useCountry";
import { BANK, OTHER, payoutChoices } from "@/lib/momoNetworks";
import { regionOf } from "@/lib/regions";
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
  referrals: Array<{ name: string; joinedAt: string; earningUntil: string; active: boolean; earned: number; paid?: number }>;
  earnings: Array<{ id: string; at: string; fromName: string; months: number; paid: number; commission: number }>;
  withdrawals: Withdrawal[];
};

const money = (v: number) => `${sym()} ${v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const date = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

const NOTICE_KEY = "hotspotpro:referral-notice-closed";

export default function ReferralsPage() {
  const me = useMe();
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState("");
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  // The benefits notice: shown until the owner closes it (remembered on this device).
  const [noticeClosed, setNoticeClosed] = useState(() => typeof window !== "undefined" && window.localStorage.getItem(NOTICE_KEY) === "1");
  const closeNotice = () => {
    setNoticeClosed(true);
    try {
      window.localStorage.setItem(NOTICE_KEY, "1");
    } catch {
      /* private mode: it just shows again next time */
    }
  };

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
        <p className="rounded-2xl border border-line bg-surface p-6 text-sm text-muted">Referrals are only for the business owner.</p>
      </section>
    );
  }

  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const link = data ? `${origin}/login?mode=register&ref=${data.code}` : "";
  const pending = data?.withdrawals.some((w) => w.status === "pending") ?? false;
  const canWithdraw = !!data && data.available >= data.minWithdrawal && !pending;

  return (
    <section className="w-full">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="mb-1 flex items-center gap-2 text-3xl font-bold tracking-tight md:text-4xl">
            Referrals
            {noticeClosed && <InfoTip label="How referrals work">
              <span className="block font-bold">How it works</span>
              1. Share your link or code with other hotspot businesses. 2. They sign up with it. 3. For their first{" "}
              {data?.months ?? 6} months, {data?.rate ?? 20}% of every subscription payment they make goes to your balance.
              Withdraw it to Mobile Money or a bank account.
            </InfoTip>}
            <InfoTip label="Referral terms">
              <span className="block font-bold">Terms</span>
              They must sign up with your link or code; referrals cannot be added later. You cannot refer your own business.
              The smallest withdrawal is {money(data?.minWithdrawal ?? 20)}, one at a time, paid by HotspotPro within a few
              working days. Fake sign-ups or spam cancel the commission they earned.
            </InfoTip>
          </h2>
          <p className="max-w-2xl text-sm text-muted">Earn {data?.rate ?? 20}% of what the businesses you invite pay.</p>
        </div>
        <button
          type="button"
          data-testid="withdraw-open"
          onClick={() => setWithdrawOpen(true)}
          disabled={!canWithdraw}
          title={
            !data ? "" : pending ? "You already have a withdrawal waiting." : data.available < data.minWithdrawal ? `You can withdraw once you have ${money(data.minWithdrawal)}.` : ""
          }
          className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Wallet size={16} />
          Withdraw Earnings
        </button>
      </div>

      {data && !noticeClosed && (
        <div data-testid="referral-notice" className="relative mb-5 rounded-2xl border border-line bg-soft px-5 py-4">
          <button
            type="button"
            onClick={closeNotice}
            aria-label="Close this notice"
            data-testid="referral-notice-close"
            className="absolute right-3 top-3 rounded-lg p-1.5 text-muted hover:bg-surface hover:text-ink"
          >
            <X size={16} />
          </button>
          <p className="mb-3 flex items-center gap-2 pr-8 text-sm font-bold text-ink">
            <Gift size={16} /> Earn money by inviting other hotspot businesses
          </p>
          <ol className="grid gap-3 text-sm text-ink-2 sm:grid-cols-2 lg:grid-cols-4">
            <li className="flex gap-2"><Link2 size={16} className="mt-0.5 shrink-0 text-muted" /><span><strong className="text-ink">Share</strong> your code or link with other WiFi business owners.</span></li>
            <li className="flex gap-2"><UserCheck size={16} className="mt-0.5 shrink-0 text-muted" /><span><strong className="text-ink">They sign up</strong> for HotspotPro with your code.</span></li>
            <li className="flex gap-2"><BadgePercent size={16} className="mt-0.5 shrink-0 text-muted" /><span><strong className="text-ink">You earn {data.rate}%</strong> of every subscription payment they make for their first {data.months} months.</span></li>
            <li className="flex gap-2"><Wallet size={16} className="mt-0.5 shrink-0 text-muted" /><span><strong className="text-ink">Cash out</strong> to Mobile Money or your bank once you have {money(data.minWithdrawal)}.</span></li>
          </ol>
        </div>
      )}

      {error && <p className="mb-4 rounded-xl border border-red-200 bg-surface px-4 py-3 text-sm text-red-700">{error}</p>}

      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5" data-testid="referral-stats">
        <Stat icon={<Users size={18} />} label="Total Referrals" value={data ? String(data.totalReferrals) : "—"} hint="Businesses you referred" />
        <Stat icon={<UserCheck size={18} />} label="Active Referrals" value={data ? String(data.activeReferrals) : "—"} hint={`Earning for ${data?.months ?? 6} months`} />
        <Stat icon={<BadgePercent size={18} />} label="Commission Rate" value={data ? `${data.rate}%` : "—"} hint="On referral payments" />
        <Stat icon={<Wallet size={18} />} label="Available Balance" value={data ? money(data.available) : "—"} hint={data ? `This month: ${money(data.thisMonth)}` : ""} accent testId="referral-available" />
        <Stat icon={<TrendingUp size={18} />} label="Total Earned" value={data ? money(data.totalEarned) : "—"} hint={data?.pending ? `${money(data.pending)} waiting to be paid` : "All-time earnings"} />
      </div>

      <article className="mb-5 overflow-hidden rounded-2xl border border-line bg-surface">
        <div className="flex items-center gap-3 border-b border-line-soft px-5 py-4">
          <Gift size={18} className="text-muted" />
          <h3 className="text-base font-bold">Share your code</h3>
        </div>
        <div className="grid grid-cols-1 gap-4 p-5 md:grid-cols-[1fr_2fr]">
          <CopyBox label="Your referral code" value={data?.code ?? ""} testId="referral-code" mono large />
          <CopyBox label="Your referral link" value={link} testId="referral-link" icon={<Link2 size={14} />} />
        </div>
      </article>

      {data && data.referrals.length > 0 && (
        <article className="mb-5 overflow-hidden rounded-2xl border border-line bg-surface">
          <div className="border-b border-line px-5 py-4">
            <h3 className="text-base font-bold">Businesses You Referred</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm" data-testid="referred-table">
              <thead className="text-xs text-muted">
                <tr>
                  <th className="px-5 py-3 font-semibold">Business</th>
                  <th className="px-5 py-3 font-semibold">Joined</th>
                  <th className="px-5 py-3 font-semibold">Earning until</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 text-right font-semibold">They paid</th>
                  <th className="px-5 py-3 text-right font-semibold">Your commission</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft">
                {data.referrals.map((r, i) => (
                  <tr key={`${r.name}-${i}`}>
                    <td className="px-5 py-3 font-semibold text-ink">{r.name}</td>
                    <td className="px-5 py-3 text-ink-2">{date(r.joinedAt)}</td>
                    <td className="px-5 py-3 text-ink-2">{date(r.earningUntil)}</td>
                    <td className="px-5 py-3">
                      <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${r.active ? "text-ink" : "text-muted"}`}>
                        <span className={`h-2 w-2 rounded-full ${r.active ? "bg-emerald-500" : "bg-faint"}`} />
                        {r.active ? "Earning" : "Ended"}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right text-ink-2">{money(r.paid ?? 0)}</td>
                    <td className="px-5 py-3 text-right font-bold text-ink">{money(r.earned)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>
      )}

      {data && data.earnings.length > 0 && (
        <article className="mb-5 overflow-hidden rounded-2xl border border-line bg-surface" data-testid="commission-list">
          <div className="border-b border-line px-5 py-4">
            <h3 className="text-base font-bold">Commission received</h3>
          </div>
          <div className="max-h-96 overflow-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-muted">
                <tr>
                  <th className="px-5 py-3 font-semibold">Date</th>
                  <th className="px-5 py-3 font-semibold">From</th>
                  <th className="px-5 py-3 font-semibold">For</th>
                  <th className="px-5 py-3 text-right font-semibold">They paid</th>
                  <th className="px-5 py-3 text-right font-semibold">Your {data.rate}%</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft">
                {data.earnings.map((e) => (
                  <tr key={e.id}>
                    <td className="px-5 py-3 text-ink-2">{date(e.at)}</td>
                    <td className="px-5 py-3 font-semibold text-ink">{e.fromName}</td>
                    <td className="px-5 py-3 text-ink-2">{e.months} month{e.months === 1 ? "" : "s"}</td>
                    <td className="px-5 py-3 text-right text-ink-2">{money(e.paid)}</td>
                    <td className="px-5 py-3 text-right font-bold text-ink">{money(e.commission)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>
      )}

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
    <div data-testid={testId} className={`rounded-2xl border border-line p-4 ${accent ? "bg-soft" : "bg-surface"}`}>
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-muted">{label}</p>
        <span className="text-muted">{icon}</span>
      </div>
      <p className="mt-2 text-2xl font-bold text-ink">{value}</p>
      <p className="mt-0.5 text-xs text-muted">{hint}</p>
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
      <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-muted">
        {icon}
        {label}
      </p>
      <div className="flex items-center gap-2 rounded-xl border border-line bg-soft-2 p-1.5 pl-3">
        <span data-testid={testId} className={`min-w-0 flex-1 truncate text-ink ${mono ? "font-mono tracking-widest" : ""} ${large ? "text-lg font-bold" : "text-sm"}`}>
          {value || "…"}
        </span>
        <button
          type="button"
          onClick={copy}
          aria-label={`Copy ${label.toLowerCase()}`}
          className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-3 py-2 text-xs font-bold ${copied ? "bg-primary text-on-primary" : "bg-surface text-ink shadow-sm hover:bg-soft"}`}
        >
          {copied ? <Check size={14} /> : <Copy size={14} />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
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
    <article className="overflow-hidden rounded-2xl border border-line bg-surface" data-testid="withdrawal-history">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
        <h3 className="text-base font-bold">Withdrawal History</h3>
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search"
            className="h-10 w-56 rounded-lg border border-line bg-surface pl-8 pr-3 text-sm outline-none focus:border-focus"
          />
        </div>
      </div>
      {withdrawals.length === 0 ? (
        <div className="flex flex-col items-center px-5 py-12 text-center">
          <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-soft text-faint">
            <Wallet size={22} />
          </span>
          <p className="font-bold text-ink">No withdrawals yet</p>
          
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted">
              <tr>
                <th className="px-5 py-3 font-semibold">Date</th>
                <th className="px-5 py-3 font-semibold">Amount</th>
                <th className="px-5 py-3 font-semibold">Paid to</th>
                <th className="px-5 py-3 font-semibold">Status</th>
                <th className="px-5 py-3 font-semibold">Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-soft">
              {rows.map((w) => (
                <tr key={w.id}>
                  <td className="px-5 py-3 text-ink-2">{date(w.at)}</td>
                  <td className="px-5 py-3 font-bold text-ink">{money(w.amount)}</td>
                  <td className="px-5 py-3 text-ink-2">
                    {w.method} · {w.account}
                    <span className="block text-xs text-faint">{w.accountName}</span>
                  </td>
                  <td className="px-5 py-3">
                    <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${STATUS_STYLE[w.status]}`}>{STATUS_LABEL[w.status]}</span>
                  </td>
                  <td className="px-5 py-3 text-xs text-muted">{w.note ?? (w.settledAt ? date(w.settledAt) : "—")}</td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-sm text-muted">No withdrawals match your search.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </article>
  );
}

function WithdrawModal({ summary, onClose, onDone }: { summary: Summary; onClose: () => void; onDone: (next: Summary) => void }) {
  const [amount, setAmount] = useState(String(summary.available));
  // The companies of the country this business is in.
  const country = useCountry();
  const [picked, setPicked] = useState("");
  const method = picked || (country ? payoutChoices(country)[0]! : "");
  const [company, setCompany] = useState("");
  const typed = method === BANK || method === OTHER;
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
      body: JSON.stringify({ amount: Number(amount), method: method === BANK ? `Bank: ${company.trim()}` : method === OTHER ? company.trim() : method, account, accountName }),
    }).catch(() => null);
    const body = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (!r?.ok) return setError(body.message ?? "Could not send the request.");
    onDone(body.summary as Summary);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
      <form onSubmit={submit} className="w-full max-w-md rounded-2xl bg-surface p-6 shadow-xl" data-testid="withdraw-modal">
        <div className="mb-4 flex items-start justify-between">
          <div>
            <h3 className="text-lg font-bold">Withdraw Earnings</h3>
            <p className="text-sm text-muted">Available: {money(summary.available)}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1 text-muted hover:bg-soft">
            <X size={18} />
          </button>
        </div>
        <label className="mb-3 block text-sm font-semibold text-ink-2">
          Amount ({sym()})
          <input type="number" min={summary.minWithdrawal} max={summary.available} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)}
            className="mt-1 h-11 w-full rounded-xl border border-line px-3 text-sm outline-none focus:border-focus" />
          <span className="mt-1 block text-xs font-normal text-faint">At least {money(summary.minWithdrawal)}.</span>
        </label>
        <label className="mb-3 block text-sm font-semibold text-ink-2">
          Pay to
          <select value={method} onChange={(e) => { setPicked(e.target.value); setCompany(""); }} disabled={!country} data-testid="withdraw-method" className="mt-1 h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus">
            {country ? payoutChoices(country).map((m) => <option key={m}>{m}</option>) : <option value="">Loading…</option>}
          </select>
          {country && <span className="mt-1 block text-xs font-normal text-faint">Your country is {country}. Change it in Settings → General.</span>}
        </label>
        {typed && (
          <label className="mb-3 block text-sm font-semibold text-ink-2">
            {method === BANK ? "Bank" : "Company"}
            <input required value={company} onChange={(e) => setCompany(e.target.value)} maxLength={34} placeholder={method === BANK ? "Name of the bank" : "Name of the Mobile Money company"} data-testid="withdraw-company"
              className="mt-1 h-11 w-full rounded-xl border border-line px-3 text-sm outline-none focus:border-focus" />
          </label>
        )}
        <label className="mb-3 block text-sm font-semibold text-ink-2">
          {method === BANK ? "Account number" : "Mobile Money number"}
          <input value={account} onChange={(e) => setAccount(e.target.value)} inputMode={method === BANK ? "text" : "tel"} placeholder={method === BANK ? "" : !country || country === "Ghana" ? "055 123 4567" : `+${regionOf(country).dialCode} …`}
            className="mt-1 h-11 w-full rounded-xl border border-line px-3 text-sm outline-none focus:border-focus" />
        </label>
        <label className="mb-4 block text-sm font-semibold text-ink-2">
          Name on the account
          <input value={accountName} onChange={(e) => setAccountName(e.target.value)}
            className="mt-1 h-11 w-full rounded-xl border border-line px-3 text-sm outline-none focus:border-focus" />
        </label>
        {error && <p className="mb-3 text-sm font-semibold text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-line px-4 py-2.5 text-sm font-bold text-ink-2">Cancel</button>
          <button type="submit" disabled={busy} className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-50">
            {busy ? "Sending…" : "Request withdrawal"}
          </button>
        </div>
      </form>
    </div>
  );
}
