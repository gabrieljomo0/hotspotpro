"use client";

// The landing page's ISP subscription section (Super admin → ISP subscriptions → Show on the landing page).

import Link from "next/link";
import { ArrowRight, Satellite } from "lucide-react";

export function LandingIsp({ feePercent }: { feePercent: number }) {
  return (
    <section id="isp" className="bg-surface py-16" data-testid="landing-isp">
      <div className="mx-auto flex max-w-[1300px] flex-wrap items-center justify-between gap-6 px-5 lg:px-8">
        <div className="flex max-w-2xl items-start gap-4">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-tint"><Satellite size={28} /></span>
          <div>
            <p className="font-bold uppercase tracking-widest text-muted">ISP subscription</p>
            <h2 className="mt-2 text-3xl font-black tracking-tight md:text-4xl">Pay your Starlink with MoMo</h2>
            <p className="mt-2 text-muted">
              Pay your Starlink bill here with Mobile Money or a card, get a reminder before it is due, or let it renew by itself. A {feePercent}% service fee is added.
            </p>
          </div>
        </div>
        <Link href="/isp" className="inline-flex items-center gap-2 rounded-lg bg-primary px-6 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover" data-testid="landing-isp-open">
          Pay my Starlink <ArrowRight size={16} />
        </Link>
      </div>
    </section>
  );
}
