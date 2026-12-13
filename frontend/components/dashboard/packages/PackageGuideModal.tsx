"use client";

// Package Guide: walks through Create Package in the same order as the form, with the same names
// (the green "Fill these" box, then the "Optional" box) and how vouchers behave afterwards.

import {
  X,
  Info,
  Tag,
  MapPin,
  Clock3,
  Gauge,
  Sparkles,
  Eye,
  Bookmark,
  CheckCircle2,
  Smartphone,
  RefreshCw,
  Users,
  Lock,
  Gift,
} from "lucide-react";
import type { ReactNode } from "react";

type Step = { icon: typeof Tag; step: number; title: string; body: ReactNode; tip?: string };

const MUST: Step[] = [
  {
    icon: Tag,
    step: 1,
    title: "Basics",
    body: (
      <>
        A <b>name</b> customers understand (e.g. &quot;Daily 3GB&quot;) and the <b>price</b>. Turn on <b>Free trial</b> for a free
        taster: it is only free, and one trial package can make <b>5 vouchers in total</b>.
      </>
    ),
    tip: "Short names sell better on the login page: Daily, 3 Days 6GB, 12 Hours.",
  },
  {
    icon: MapPin,
    step: 2,
    title: "Where it's sold",
    body: (
      <>
        Pick the <b>site</b>; its routers are ticked for you. Untick any router that should not sell it, or choose <b>Universal</b>{" "}
        for every router. <b>Lock to router</b> keeps vouchers from this package on those routers only. <b>Agents</b> lets you
        give the package to all agents or to chosen ones.
      </>
    ),
    tip: "No router yet? Add one under Configuration → Routers first; a package needs at least one router.",
  },
  {
    icon: Clock3,
    step: 3,
    title: "Time & data",
    body: (
      <>
        <b>Ends by</b>: <b>Time</b> (unlimited data until the days or hours run out), <b>Data</b> (no time limit, ends when the
        data is used) or <b>Time + data</b> (ends when either runs out). Data has 1 to 20 GB in the list, or <b>Custom amount</b>{" "}
        for any MB or GB. <b>Starts counting</b>: at first sign-in (keeps running when they sign off) or only while online.
      </>
    ),
    tip: "Standard for data is 5 GB. Example: 20 for 3 days with a 6 GB cap.",
  },
  {
    icon: Gauge,
    step: 4,
    title: "Speed & devices",
    body: (
      <>
        One <b>speed</b> for download and upload (standard is 10 Mbps). Choose <b>Custom</b> to type your own, or different
        download and upload speeds. Then how many <b>devices</b> one voucher serves (below).
      </>
    ),
  },
];

const DEVICES: { icon: typeof Tag; title: string; body: string }[] = [
  { icon: Smartphone, title: "One", body: "Only the first phone that signs in can use the voucher." },
  {
    icon: RefreshCw,
    title: "Swap",
    body: "One device at a time. While it is online nobody else gets in; once it is offline another device can take it, and the first device must then use a new voucher.",
  },
  { icon: Users, title: "Several", body: "Up to the number you set, online at the same time." },
];

const OPTIONAL: Step[] = [
  {
    icon: Sparkles,
    step: 5,
    title: "Advanced features",
    body: (
      <>
        <b>Hotspot</b> and <b>PPPoE</b> are on by default. Switch on the rest only when needed: <b>Burst</b> (short speed boost),{" "}
        <b>Schedule</b> (only at set times), <b>Slow down</b> (lower speed after an amount instead of cutting off), <b>Prune
        vouchers</b> (clear finished vouchers) and <b>Agent reselling</b> (an agent price).
      </>
    ),
  },
  {
    icon: Eye,
    step: 6,
    title: "Visibility",
    body: (
      <>
        <b>Active</b>: on the login page and ready to sell. <b>Hidden</b>: not on the login page, but its vouchers still work.{" "}
        <b>Disabled</b>: off, nobody can buy or use it. <b>Feature it</b> lists it first with a &quot;Popular&quot; badge;{" "}
        <b>Order</b> breaks ties between packages of the same price.
      </>
    ),
  },
];

const AFTER: { icon: typeof Tag; title: string; body: ReactNode }[] = [
  {
    icon: Bookmark,
    title: "Templates",
    body: (
      <>
        <b>Quick templates</b> fill the form for common ways of selling (by time, time + data, data only, hours, free trial).
        Tick <b>Also save as a template</b> when creating a package to reuse it; <b>Agents can use this template too</b> shares
        it with your agents.
      </>
    ),
  },
  {
    icon: Lock,
    title: "Editing a package",
    body: (
      <>
        <b>Apply now</b> saves and keeps you on the page; <b>Save &amp; close</b> saves and goes back. Routers pick the change up
        on their next check-in.
      </>
    ),
  },
  {
    icon: Gift,
    title: "Making vouchers",
    body: (
      <>
        On <b>Vouchers</b>, pick the package and how many. A locked package fills in its routers by itself; a free trial shows how
        many of its 5 vouchers are left.
      </>
    ),
  },
];

function StepCard({ item, must }: { item: Step; must: boolean }) {
  const Icon = item.icon;
  return (
    <div className="rounded-xl border border-line-soft bg-surface p-4">
      <p className="flex items-center gap-2 text-sm font-bold text-ink">
        <span
          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-black ${
            must ? "bg-[#16a34a] text-white" : "bg-soft text-ink-2"
          }`}
        >
          {item.step}
        </span>
        <Icon size={15} />
        {item.title}
      </p>
      <p className="mt-1.5 text-sm text-ink-2">{item.body}</p>
      {item.tip && <p className="mt-1.5 text-xs italic text-faint">Tip: {item.tip}</p>}
    </div>
  );
}

export function PackageGuideModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[220] flex items-center justify-center bg-slate-950/50 p-4">
      <button type="button" aria-label="Close" className="absolute inset-0" onClick={onClose} />

      <div data-testid="package-guide" className="relative z-10 max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-surface shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line-soft bg-surface px-6 py-5">
          <div>
            <h2 className="text-base font-bold text-ink">Package Guide</h2>
            <p className="text-xs text-muted">How Create Package works, step by step.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-muted hover:bg-soft">
            <X size={18} />
          </button>
        </div>

        <div className="space-y-6 px-6 py-6">
          <div className="flex gap-3 rounded-xl border border-line bg-soft/50 p-4">
            <Info size={18} className="shrink-0 text-ink-2" />
            <p className="text-sm text-ink-2">
              A package is what a customer buys: a price, how long or how much data, a speed and how many devices. You make vouchers
              from it, and customers can buy it on the login page.
            </p>
          </div>

          <section>
            <p className="mb-1 flex items-center gap-2 text-sm font-bold text-ink">
              <span className="rounded-full bg-[#16a34a] px-2.5 py-0.5 text-xs text-white">Fill these</span>
              The green box: every package needs these
            </p>
            <div className="mt-3 space-y-3 rounded-2xl border-2 border-[#16a34a] bg-[rgba(22,163,74,0.06)] p-3">
              {MUST.map((item) => (
                <StepCard key={item.title} item={item} must />
              ))}
              <div className="grid gap-2 sm:grid-cols-3">
                {DEVICES.map((d) => {
                  const Icon = d.icon;
                  return (
                    <div key={d.title} className="rounded-xl border border-line-soft bg-surface p-3">
                      <p className="flex items-center gap-1.5 text-sm font-bold text-ink">
                        <Icon size={14} />
                        {d.title}
                      </p>
                      <p className="mt-1 text-xs text-ink-2">{d.body}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          <section>
            <p className="mb-1 flex items-center gap-2 text-sm font-bold text-ink">
              <span className="rounded-full bg-soft px-2.5 py-0.5 text-xs text-muted">Optional</span>
              Change only if you need to
            </p>
            <div className="mt-3 space-y-3 rounded-2xl border-2 border-line p-3">
              {OPTIONAL.map((item) => (
                <StepCard key={item.title} item={item} must={false} />
              ))}
            </div>
          </section>

          <section>
            <p className="mb-3 text-sm font-bold text-ink">After you create it</p>
            <div className="grid gap-3 sm:grid-cols-3">
              {AFTER.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.title} className="rounded-xl border border-line-soft bg-surface p-4">
                    <p className="flex items-center gap-2 text-sm font-bold text-ink">
                      <Icon size={15} />
                      {item.title}
                    </p>
                    <p className="mt-1.5 text-xs text-ink-2">{item.body}</p>
                  </div>
                );
              })}
            </div>
          </section>

          <div className="rounded-xl border border-line-soft bg-surface p-4">
            <p className="mb-2 text-sm font-bold text-ink">Good habits</p>
            <ul className="space-y-1.5">
              {[
                "Offer a few clear choices: a daily, a 3-day and a data bundle.",
                "Keep one free trial so new customers can try the Wi-Fi.",
                "Feature your best-value package so it shows first.",
                "Use Swap when customers move between their own phone and laptop.",
              ].map((item) => (
                <li key={item} className="flex items-start gap-2 text-sm text-ink-2">
                  <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-[#16a34a]" />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-xl border border-line bg-surface px-5 py-3 text-sm font-bold text-ink-2 hover:bg-soft"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
