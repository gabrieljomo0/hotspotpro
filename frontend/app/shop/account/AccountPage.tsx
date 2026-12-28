"use client";

import Link from "next/link";
import { useState } from "react";

import { TowerLoading } from "@/components/TowerLoader";
import { dayText } from "@/lib/dates";
import { ShopHeader } from "../ShopHeader";
import { ShopAccountForm, useShopper } from "../shopAccount";
import { money } from "../shopCart";

const STATUS: Record<string, string> = { new: "Waiting", paid: "Paid", confirmed: "Confirmed", shipped: "On its way", delivered: "Delivered", cancelled: "Cancelled", valid: "Invoice", expired: "Invoice, prices expired" };

/** My shop account: what was ordered and invoiced from this browser, and the name, number and messages. */
export function AccountPage() {
  const { shopper, history, setAnswer } = useShopper();
  const [saved, setSaved] = useState(false);

  async function signOut() {
    await fetch("/api/shop/account", { method: "DELETE" }).catch(() => undefined);
    setAnswer({ customer: null, history: [] });
    setSaved(false);
  }

  return (
    <main className="min-h-screen bg-soft text-ink">
      <ShopHeader />
      <div className="mx-auto max-w-[1100px] px-4 py-8 sm:px-5">
        {shopper === undefined ? (
          <div className="py-16"><TowerLoading label="Loading" /></div>
        ) : !shopper ? (
          <div className="mx-auto max-w-lg">
            <ShopAccountForm title="Your shop account" hint="Only for the shop and invoices. No password needed." button="Continue" onDone={setAnswer} />
          </div>
        ) : (
          <>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <h1 className="text-3xl font-black">Hello {shopper.name.split(" ")[0]}</h1>
              <button type="button" onClick={() => void signOut()} className="rounded-lg border border-line-strong bg-surface px-4 py-2 text-sm font-semibold hover:bg-soft" data-testid="shop-account-out">Sign out</button>
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
              <section className="h-fit rounded-2xl border border-line bg-surface p-5 sm:p-6">
                <h2 className="text-xl font-black">My orders and invoices</h2>
                <p className="mt-1 text-sm text-muted">The ones made in this browser.</p>
                {history.length ? (
                  <ul className="mt-3 divide-y divide-line" data-testid="shop-history">
                    {history.map((h) => (
                      <li key={h.number} className="flex items-center justify-between gap-3 py-3 text-sm">
                        <span><strong className="block">{h.number}</strong><span className="text-muted">{dayText(h.at)} · {STATUS[h.status] ?? h.status}</span></span>
                        <span className="text-right"><strong className="block tabular-nums">{h.total > 0 ? money(h.total, h.currency) : "Price on request"}</strong>{h.payId && <Link href={`/shop/cart?send=${h.payId}`} className="font-bold underline">Payment</Link>}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-4 text-sm">Nothing yet. <Link href="/shop" className="font-bold underline">Go to the shop</Link> or <Link href="/hotspot-plan" className="font-bold underline">plan a hotspot</Link>.</p>
                )}
              </section>
              <div>
                <ShopAccountForm key={JSON.stringify(shopper)} start={shopper} title="My details" hint="Change your name, number or messages." button="Save" onDone={(a) => { setAnswer(a); setSaved(true); }} />
                {saved && <p role="status" className="mt-3 text-sm font-semibold">Saved.</p>}
              </div>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
