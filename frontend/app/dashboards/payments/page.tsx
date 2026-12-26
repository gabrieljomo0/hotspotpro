"use client";

// Payment → Plans: the ways to pay HotspotPro that the platform has switched on (a share of sales, a flat fee
// per router) and the one-time extras, live from the server. While the platform is not charging, all is free.

import { askConfirm } from "@/components/dashboard/shared/askConfirm";
import { useState } from "react";
import dynamic from "next/dynamic";
import { Check } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { Figure, PaymentTabs } from "@/components/dashboard/payments/PaymentTabs";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { accessChanged, useAccess } from "@/components/dashboard/shared/useAccess";
import { billingChanged, billingMoney, useBilling, type BillingInfo, type ExtraKey, type PayPlan } from "@/components/dashboard/shared/useBilling";

const PaystackRenew = dynamic(() => import("@/components/dashboard/settings/PaystackRenew").then((m) => m.PaystackRenew), { ssr: false });

const EXTRA_TEXT: Record<ExtraKey, string> = {
  remote: "Open your routers from anywhere, without being on their network.",
  balancing: "Share your traffic over two or more internet lines, and keep going when one fails.",
  brand: "Put your own name at the bottom of your login page, or show none.",
  wishes: "Text a greeting or an offer to your customers, and show your own wish on your login page.",
};

export default function PlansPage() {
  const { vouchers, packages, routers, showToast } = useDashboard();
  const access = useAccess();
  const billing = useBilling();
  const [paying, setPaying] = useState<"flat" | ExtraKey | null>(null);
  const [busy, setBusy] = useState(false);
  const free = access?.mode === "free";
  const planName = !access || !billing ? "…" : free ? (access.given ? "Free access" : "Free") : billing.plan === "flat" ? "Flat fee" : "Share of sales";

  async function backToShare() {
    if (!(await askConfirm("Go back to paying a share of your sales? The share starts when your first router runs out. What you paid ahead for the others is taken off your next bills.", "Change"))) return;
    setBusy(true);
    const r = await fetch("/api/billing", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan: "percent" }) }).catch(() => null);
    setBusy(false);
    if (!r?.ok) return showToast("Could not change the plan. Try again.");
    billingChanged();
    accessChanged();
  }
  function start(what: "flat" | ExtraKey) {
    if (billing?.enabled) setPaying(what);
    else showToast("Online payment is not available yet. Contact HotspotPro support.");
  }

  const cards = billing ? planCards(billing) : [];
  const extra = billing?.extras.find((e) => e.key === paying);
  const button = "mt-5 w-full rounded-xl px-4 py-2.5 text-sm font-bold disabled:opacity-60";

  return (
    <PaymentTabs active="plans">
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Figure label="Your plan" value={planName} tone={free ? "good" : undefined} tip={access?.given ? "HotspotPro gave you free access: there is no subscription to pay." : free ? "HotspotPro is free right now. Everything works and your Wi-Fi never switches off for payment. The prices below start when charging starts." : undefined} />
        <Figure label="Vouchers" value={vouchers.length} />
        <Figure label="Packages" value={packages.length} />
        <Figure label="Routers" value={routers.length} />
      </div>

      <div className={`grid gap-4 ${cards.length > 1 ? "md:grid-cols-2" : ""}`}>
        {cards.map((card) => {
          const current = !free && billing?.plan === card.key;
          return (
            <article key={card.key} data-testid={`plan-${card.key}`} className={`flex flex-col rounded-2xl border p-5 ${current ? "border-primary bg-soft ring-1 ring-primary" : "border-line bg-surface"}`}>
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 text-base font-bold text-ink">{card.title}<InfoTip label={`About ${card.title}`}>{card.tip}</InfoTip></h3>
                {current && <span className="rounded-full bg-primary px-2.5 py-0.5 text-xs font-bold text-on-primary">Your plan</span>}
              </div>
              <p className="mt-2"><span className="text-2xl font-black text-ink">{card.price}</span><span className="text-sm text-muted"> {card.per}</span></p>
              <ul className={`mt-4 flex-1 gap-x-6 gap-y-1.5 text-sm text-ink-2 ${cards.length > 1 ? "space-y-1.5" : "grid sm:grid-cols-2"}`}>
                {card.lines.map((line) => <li key={line} className="flex items-center gap-2"><Check size={14} className="shrink-0 text-emerald-600" />{line}</li>)}
              </ul>
              {free ? (
                cards.length > 1 && !access?.given && <p className="mt-5 text-center text-xs font-semibold text-muted">You choose when charging starts</p>
              ) : !current && card.key === "flat" ? (
                <button type="button" onClick={() => start("flat")} className={`${button} bg-primary text-on-primary hover:bg-primary-hover`} data-testid="choose-flat">Pay and switch to this</button>
              ) : !current ? (
                <button type="button" disabled={busy} onClick={() => void backToShare()} className={`${button} border border-line text-ink hover:bg-soft`} data-testid="choose-percent">Switch to this</button>
              ) : null}
            </article>
          );
        })}
      </div>

      {billing && billing.extras.length > 0 && (
        <article className="mt-6 rounded-2xl border border-line bg-surface p-5" data-testid="extras">
          <h3 className="mb-4 flex items-center gap-1.5 text-base font-bold text-ink">
            One-time extras
            <InfoTip label="About extras">Not part of either plan. You pay once and keep it for all your routers.</InfoTip>
          </h3>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {billing.extras.map((e) => (
              <div key={e.key} className="flex flex-col rounded-xl border border-line-soft p-4" data-testid={`extra-${e.key}`}>
                <p className="flex items-center gap-1 text-sm font-bold text-ink">{e.label}<InfoTip label={`About ${e.label}`}>{EXTRA_TEXT[e.key]}</InfoTip></p>
                {e.state === "owned" ? (
                  <p className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-emerald-600"><Check size={14} /> Yours</p>
                ) : (
                  <>
                    <p className="mt-1"><span className="text-lg font-black text-ink">{billingMoney(e.price, billing.currency)}</span><span className="text-xs text-muted"> one time</span></p>
                    <p className="mt-1 flex-1 text-xs text-muted">
                      {e.state === "free" ? "Free to use for now." : e.state === "bill" ? "You are using it: it is on your next bill." : ""}
                    </p>
                    <button type="button" onClick={() => start(e.key)} className="mt-3 rounded-xl border border-line px-3 py-2 text-sm font-bold text-ink hover:bg-soft">Buy</button>
                  </>
                )}
              </div>
            ))}
          </div>
        </article>
      )}

      {paying === "flat" && billing && <PaystackRenew billing={billing} plan="flat" onClose={() => setPaying(null)} />}
      {extra && billing && (
        <PaystackRenew
          billing={billing}
          onClose={() => setPaying(null)}
          addon={{ product: extra.key, title: extra.label, once: true, monthlyFee: extra.price, intro: "You pay once and keep it for all your routers.", onPaid: () => undefined }}
        />
      )}
    </PaymentTabs>
  );
}

function planCards(b: BillingInfo): { key: PayPlan; title: string; price: string; per: string; lines: string[]; tip: string }[] {
  const all = ["Unlimited vouchers and packages", "Agents, PPPoE and Mobile Money", "Login page designer"];
  const out = [];
  if (b.share) {
    out.push({
      key: "percent" as const, title: "Share of sales", price: `${b.share.rate}%`, per: "of what you sell",
      lines: [...all, "Unlimited routers", "No sales, nothing to pay", ...(b.share.smsPercent > 0 ? [`SMS service: ${b.share.smsPercent}% more, only while SMS is on`] : [])],
      tip: "Every 30 days you pay this share of the vouchers you sold. Your customers' money still goes straight to you.",
    });
  }
  if (b.flat) {
    out.push({
      key: "flat" as const, title: "Flat fee", price: billingMoney(b.flat.perRouter, b.currency), per: "a router each month",
      lines: [...all, "The same price however much you sell", ...(b.flat.smsMonthly > 0 ? [`SMS service: ${billingMoney(b.flat.smsMonthly, b.currency)} a month, only while SMS is on`] : [])],
      tip: "Paid ahead, and each router has its own date. If one is not paid, only that router is switched off. A router you add later has 7 days before it must be paid.",
    });
  }
  return out;
}
