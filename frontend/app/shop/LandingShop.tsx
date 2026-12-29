"use client";

// The landing page's Shop section: more items come up while scrolling (up to MOST, so the rest of the page can be
// reached), then the way into the Shop, which goes on to the last item. Shows only when the Shop is open and has items.

import Link from "next/link";
import { useMemo } from "react";
import { ArrowRight, Calculator } from "lucide-react";

import { CardShapes, Photo, Price, SHOP_GRID } from "./ProductCard";
import { percentOff, useShopProducts, type ShopProduct } from "./shopCart";
import { orderProducts } from "./shopList";
import { useMoreOnScroll } from "./useMoreOnScroll";

const STEP = 10;
const MOST = 40;

/** On sale first, then one of each category in turn, so the first rows show what the shop has. */
function mixed(list: ShopProduct[]) {
  const groups = new Map<string, ShopProduct[]>();
  for (const p of orderProducts(list).filter((x) => x.photoUrl)) groups.set(p.category, [...(groups.get(p.category) ?? []), p]);
  const out: ShopProduct[] = [];
  for (let i = 0; out.length < MOST && [...groups.values()].some((g) => g[i]); i += 1) for (const g of groups.values()) if (g[i]) out.push(g[i]!);
  return orderProducts(out).slice(0, MOST);
}

export function LandingShop({ planOn, shopHref }: { planOn: boolean; shopHref: string }) {
  const shop = useShopProducts();
  const total = shop?.open ? shop.products.length : 0;
  const items = useMemo(() => (shop?.open ? mixed(shop.products.filter((p) => p.inStock || p.soon)) : []), [shop]);
  const { limit, more, end } = useMoreOnScroll(items.length, STEP);
  if (!items.length) return null;
  const external = /^https?:/.test(shopHref);
  const link = (p: ShopProduct) => (external ? shopHref : `${shopHref}?q=${encodeURIComponent(p.name)}`);
  return (
    <section id="shop" className="bg-soft py-16" data-testid="landing-shop">
      <div className="mx-auto max-w-[1400px] px-4 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-3xl font-black tracking-tight md:text-4xl">Shop networking gear</h2>
            <p className="mt-2 max-w-2xl text-muted">Routers, access points, switches and cables for your hotspot.</p>
          </div>
          {planOn && (
            <Link href="/hotspot-plan" className="inline-flex items-center gap-2 rounded-lg border border-line-strong bg-surface px-5 py-3 text-sm font-bold hover:bg-soft">
              <Calculator size={16} /> Get an estimate
            </Link>
          )}
        </div>
        {!external && (
          <nav aria-label="Shop categories" className="mt-6 flex gap-2 overflow-x-auto pb-2 max-md:[scrollbar-width:none] md:flex-wrap">
            {shop!.categories.map((c) => <Link key={c} href={`${shopHref}?c=${encodeURIComponent(c)}`} className="shrink-0 rounded-full border border-line bg-surface px-4 py-2 text-sm font-semibold hover:border-line-strong">{c}</Link>)}
          </nav>
        )}
        <div className={`mt-5 ${SHOP_GRID}`}>
          {items.slice(0, limit).map((p, i) => (
            <Link key={p.id} href={link(p)} target={external ? "_blank" : undefined} data-testid="landing-product" style={{ animationDelay: `${(i % STEP) * 30}ms` }} className="hp-rise group relative flex flex-col overflow-hidden rounded-xl border border-line bg-surface transition-shadow hover:shadow-[0_10px_28px_rgba(26,26,26,0.12)]">
              {percentOff(p) > 0 && <span className="absolute left-2 top-2 z-10 rounded bg-red-600 px-2 py-1 text-xs font-bold text-white">-{percentOff(p)}%</span>}
              <span className="flex aspect-square items-center justify-center overflow-hidden bg-white p-4"><Photo p={p} /></span>
              <span className="flex flex-1 flex-col border-t border-line-soft p-3">
                <span className="truncate text-xs text-muted">{p.brand || p.category}</span>
                <span className="mb-2 mt-0.5 line-clamp-2 text-sm font-semibold leading-5 group-hover:underline">{p.name}</span>
                <span className="mt-auto"><Price p={p} /></span>
              </span>
            </Link>
          ))}
          {more && <CardShapes />}
        </div>
        <div ref={end} className="h-px" />
        <div className="mt-8 text-center">
          <Link href={shopHref} target={external ? "_blank" : undefined} className="inline-flex items-center gap-2 rounded-lg bg-primary px-7 py-4 font-bold text-on-primary hover:bg-primary-hover" data-testid="landing-shop-open">
            {total > items.length ? `See all ${total} items` : "Visit the shop"} <ArrowRight size={18} />
          </Link>
        </div>
      </div>
    </section>
  );
}
