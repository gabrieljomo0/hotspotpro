"use client";

// The landing page's Hotspot Plan section: the ready-made setups the super admin published
// (Super admin → Hotspot plans), each opening on the Hotspot Plan page, and a way to design your own.

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, Calculator } from "lucide-react";

import { SetupCover } from "./SetupMedia";
import { platformMoney, usePlatformCurrency } from "@/lib/platformMoney";

type Setup = { id: string; name: string; description: string; tier?: string; placeTypeId?: string; users?: number; photos?: string[]; chooseAps?: boolean; from?: number; notPriced?: string[] };
type Plan = { open: boolean; examplePrices?: boolean; separate?: string[]; packages?: Setup[]; types?: { id: string; name: string }[] };

const cedis = (n: number) => platformMoney(n, 0);

export function LandingPlans() {
  usePlatformCurrency(); // re-render once the platform currency is known
  const [plan, setPlan] = useState<Plan | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/plan", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!cancelled) setPlan(d); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);
  const setups = plan?.open ? (plan.packages ?? []).slice(0, 8) : [];
  if (!plan?.open) return null;
  const more = (plan.packages ?? []).length - setups.length;
  return (
    <section id="plans" className="bg-surface py-16" data-testid="landing-plans">
      <div className="mx-auto max-w-[1300px] px-5 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-bold uppercase tracking-widest text-muted">Hotspot plans</p>
            <h2 className="mt-2 text-3xl font-black tracking-tight md:text-4xl">Ready-made hotspot setups</h2>
            <p className="mt-2 max-w-2xl text-muted">See what each setup includes, get an estimate and print it. Or design your own.{plan.separate?.length ? " Prices are for the equipment. The service charge, poles and transport are agreed with your installer." : ""}</p>
          </div>
          <Link href="/hotspot-plan?design=1" className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover" data-testid="landing-plans-design">
            <Calculator size={16} /> Design my own
          </Link>
        </div>
        {setups.length > 0 && (
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {setups.map((s) => {
              const place = plan.types?.find((t) => t.id === s.placeTypeId)?.name;
              return (
                <Link key={s.id} href={`/hotspot-plan?setup=${encodeURIComponent(s.id)}`} className="flex flex-col overflow-hidden rounded-2xl border border-line bg-surface transition hover:-translate-y-1 hover:shadow-lg" data-testid="landing-plan">
                  <SetupCover photos={s.photos} alt={s.name} className="h-40" />
                  <span className="flex flex-1 flex-col p-4">
                    <span className="flex flex-wrap gap-1.5">
                      {s.tier && <span className="rounded-full bg-primary px-2.5 py-0.5 text-xs font-bold text-on-primary">{s.tier}</span>}
                      {place && place !== s.tier && <span className="rounded-full bg-tint px-2.5 py-0.5 text-xs font-semibold">{place}</span>}
                    </span>
                    <span className="mt-2 block font-bold">{s.name}</span>
                    {s.users && <span className="block text-sm text-muted">About {s.users.toLocaleString(undefined)} users</span>}
                    <span className="mt-auto flex items-center justify-between pt-3">
                      {typeof s.from === "number" && !plan.examplePrices && !s.notPriced?.length && <span className="text-lg font-black">{s.chooseAps ? "From " : ""}{cedis(s.from)}</span>}
                      <ArrowRight size={18} />
                    </span>
                  </span>
                </Link>
              );
            })}
          </div>
        )}
        {more > 0 && <p className="mt-6 text-center"><Link href="/hotspot-plan" className="font-bold underline" data-testid="landing-plans-more">See {more} more setup{more === 1 ? "" : "s"}</Link></p>}
      </div>
    </section>
  );
}
