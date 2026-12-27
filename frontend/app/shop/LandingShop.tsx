"use client";

// The landing page's Shop section: a few items for sale and the way into the Shop, plus the hotspot
// estimate when that is switched on. Shows only when the Shop is open and has items.

import Link from "next/link";
import { ArrowRight, Calculator, Package } from "lucide-react";

import { money, percentOff, useShopProducts } from "./shopCart";

export function LandingShop({ planOn, shopHref }: { planOn: boolean; shopHref: string }) {
  const shop = useShopProducts();
  const items = shop?.open ? shop.products.filter((p) => p.inStock || p.soon).sort((a, b) => Number(!!a.soon) - Number(!!b.soon) || percentOff(b) - percentOff(a)).slice(0, 4) : [];
  if (!items.length) return null;
  const selling = items.some((p) => !p.soon);
  const external = /^https?:/.test(shopHref);
  return (
    <section id="shop" className="bg-soft py-16" data-testid="landing-shop">
      <div className="mx-auto max-w-[1300px] px-5 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-bold uppercase tracking-widest text-muted">Shop</p>
            <h2 className="mt-2 text-3xl font-black tracking-tight md:text-4xl">{selling ? "Networking gear, delivered" : "Networking gear for your hotspot"}</h2>
            <p className="mt-2 max-w-2xl text-muted">Routers, access points, switches and cables for your hotspot.{selling ? " Order online and we ship it to you." : " Prices are coming soon."}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {planOn && (
              <Link href="/hotspot-plan" className="inline-flex items-center gap-2 rounded-lg border border-line-strong bg-surface px-5 py-3 text-sm font-bold hover:bg-soft">
                <Calculator size={16} /> Get an estimate
              </Link>
            )}
            <Link href={shopHref} target={external ? "_blank" : undefined} className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover" data-testid="landing-shop-open">
              Visit the shop <ArrowRight size={16} />
            </Link>
          </div>
        </div>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((p) => (
            <Link key={p.id} href={shopHref} target={external ? "_blank" : undefined} className="relative flex flex-col overflow-hidden rounded-2xl border border-line bg-surface transition hover:-translate-y-1 hover:shadow-lg">
              {percentOff(p) > 0 && <span className="absolute left-3 top-3 rounded-full bg-red-600 px-2.5 py-1 text-xs font-bold text-white">-{percentOff(p)}%</span>}
              <span className="flex h-40 items-center justify-center bg-white p-4">
                {p.photoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.photoUrl} alt={p.name} className="h-full w-full object-contain" loading="lazy" />
                ) : (
                  <Package size={36} className="text-faint" />
                )}
              </span>
              <span className="p-4">
                <span className="block text-xs font-semibold text-muted">{p.category}</span>
                <span className="block font-bold">{p.name}</span>
                <span className="mt-1 block font-black">{p.soon ? "Price coming soon" : money(p.price)}{!p.soon && p.oldPrice ? <span className="ml-2 text-sm font-normal text-muted line-through">{money(p.oldPrice)}</span> : null}</span>
              </span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
