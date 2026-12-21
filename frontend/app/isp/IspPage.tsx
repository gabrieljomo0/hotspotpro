"use client";

// /isp: pay your Starlink (or other internet) bill through HotspotPro with MoMo or a card, get reminders
// before it is due, or let it renew by itself. No account needed: the private link is kept on this device
// and comes in every reminder text.

import Link from "next/link";
import { ArrowLeft, BellRing, CreditCard, RefreshCw, Wifi } from "lucide-react";

import { IspSubscriptions } from "@/components/isp/IspSubscriptions";

export function IspPage() {
  return (
    <main className="min-h-screen bg-soft text-ink">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-20 max-w-[1100px] items-center gap-4 px-5 lg:px-8">
          <Link href="/" className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-on-primary"><Wifi className="h-6 w-6" /></span>
            <span>
              <span className="block text-xl font-bold leading-none">HotspotPro</span>
              <span className="mt-1 block text-xs text-muted">ISP subscription</span>
            </span>
          </Link>
          <Link href="/" className="ml-auto flex items-center gap-2 text-sm font-medium text-muted hover:underline"><ArrowLeft size={16} /> Back to home</Link>
        </div>
      </header>
      <section className="mx-auto max-w-[1100px] px-5 py-10 lg:px-8">
        <p className="font-bold uppercase tracking-widest text-muted">ISP subscription</p>
        <h1 className="mt-2 text-3xl font-black tracking-tight md:text-4xl">Pay your Starlink here</h1>
        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          {[
            { Icon: CreditCard, t: "MoMo or card", d: "MTN, Telecel, AirtelTigo, Visa or Mastercard." },
            { Icon: BellRing, t: "Reminders", d: "A text before your bill is due." },
            { Icon: RefreshCw, t: "Renews itself", d: "If you want, we charge it again each month." },
          ].map(({ Icon, t, d }) => (
            <div key={t} className="flex items-start gap-3 rounded-2xl bg-surface p-4">
              <Icon size={20} className="mt-0.5 shrink-0" />
              <div><p className="font-bold">{t}</p><p className="text-sm text-muted">{d}</p></div>
            </div>
          ))}
        </div>
        <div className="mt-8"><IspSubscriptions returnPath="/isp" /></div>
      </section>
    </main>
  );
}
