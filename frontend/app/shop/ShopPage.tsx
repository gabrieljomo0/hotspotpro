"use client";

// The public Shop: routers, access points, switches, cables and other networking gear the super admin
// lists under Super admin → Shop. Add to the cart, then order from the cart page; we call back to
// confirm, take payment and deliver. Switched on or off under Super admin → Landing menu.

import Link from "next/link";
import { useMemo, useState } from "react";
import { Check, Package, Search, ShoppingCart, X } from "lucide-react";

import { TowerLoading } from "@/components/TowerLoader";
import { ShopHeader } from "./ShopHeader";
import { cedis, useCart, useShopProducts, type ShopProduct } from "./shopCart";

function Photo({ p, className = "" }: { p: ShopProduct; className?: string }) {
  return p.photoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={p.photoUrl} alt={p.name} className={`h-full w-full object-contain ${className}`} loading="lazy" />
  ) : (
    <Package size={40} className="text-faint" />
  );
}

function Price({ p }: { p: ShopProduct }) {
  return (
    <p className="flex flex-wrap items-baseline gap-2">
      <span className="text-lg font-black text-ink">{cedis(p.price)}</span>
      {p.oldPrice && <span className="text-sm text-muted line-through">{cedis(p.oldPrice)}</span>}
    </p>
  );
}

export function ShopPage() {
  const shop = useShopProducts();
  const { lines, add } = useCart();
  const [category, setCategory] = useState("All");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<ShopProduct | null>(null);
  const [added, setAdded] = useState<string | null>(null);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (shop?.products ?? []).filter(
      (p) => (category === "All" || p.category === category) && (!q || `${p.name} ${p.description} ${p.category}`.toLowerCase().includes(q)),
    );
  }, [shop, category, query]);

  function addToCart(p: ShopProduct) {
    add(p.id);
    setAdded(p.id);
    window.setTimeout(() => setAdded((cur) => (cur === p.id ? null : cur)), 1500);
  }
  const inCart = (id: string) => lines.find((l) => l.productId === id)?.qty ?? 0;

  return (
    <main className="min-h-screen bg-surface text-ink">
      <ShopHeader />
      <section className="bg-soft py-10">
        <div className="mx-auto max-w-[1300px] px-5 lg:px-8">
          <p className="font-bold uppercase tracking-widest text-muted">Shop</p>
          <h1 className="mt-3 max-w-3xl text-4xl font-black leading-tight md:text-5xl">Networking gear for your hotspot</h1>
          <p className="mt-4 max-w-2xl text-lg leading-8 text-muted">
            Routers, access points, switches and cables. Add what you need to your cart and place your order: we call you
            to confirm, then deliver anywhere in Ghana.
          </p>
          <Link href="/hotspot-plan" className="mt-5 inline-block text-sm font-bold underline">
            Not sure what you need? Get an estimate for your hotspot
          </Link>
        </div>
      </section>

      {shop === undefined ? (
        <div className="py-16"><TowerLoading label="Loading" /></div>
      ) : !shop || !shop.open ? (
        <p className="py-16 text-center text-muted" data-testid="shop-closed">The shop is closed right now. Please check back soon.</p>
      ) : (
        <div className="mx-auto max-w-[1300px] px-5 py-8 lg:px-8">
          <div className="mb-6 flex flex-wrap items-center gap-2">
            {["All", ...shop.categories].map((c) => (
              <button
                key={c}
                type="button"
                data-testid="shop-category"
                aria-pressed={category === c}
                onClick={() => setCategory(c)}
                className={`rounded-full border px-4 py-2 text-sm font-semibold transition ${category === c ? "border-primary bg-tint text-ink ring-1 ring-primary" : "border-line text-ink-2 hover:border-line-strong"}`}
              >
                {c}
              </button>
            ))}
            <label className="ml-auto flex h-10 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm">
              <Search size={15} className="text-faint" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search the shop" className="w-48 bg-transparent outline-none" data-testid="shop-search" />
            </label>
          </div>

          {shown.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-line px-5 py-14 text-center text-muted" data-testid="shop-empty">
              {shop.products.length === 0 ? "New stock is on the way. Please check back soon." : "Nothing matches. Try another search."}
            </p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" data-testid="shop-grid">
              {shown.map((p) => (
                <article key={p.id} data-testid="shop-product" className="flex flex-col overflow-hidden rounded-2xl border border-line bg-surface">
                  <button type="button" onClick={() => setOpen(p)} className="flex h-48 items-center justify-center bg-white p-4" aria-label={`See ${p.name}`}>
                    <Photo p={p} />
                  </button>
                  <div className="flex flex-1 flex-col p-4">
                    <p className="text-xs font-semibold text-muted">{p.category}</p>
                    <button type="button" onClick={() => setOpen(p)} className="mt-0.5 text-left font-bold leading-snug hover:underline">{p.name}</button>
                    {p.description && <p className="mt-1 line-clamp-2 text-sm text-muted">{p.description}</p>}
                    <div className="mt-auto pt-3">
                      <Price p={p} />
                      {p.inStock ? (
                        <button
                          type="button"
                          data-testid="shop-add"
                          onClick={() => addToCart(p)}
                          className="mt-3 inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary text-sm font-bold text-on-primary hover:bg-primary-hover"
                        >
                          {added === p.id ? <><Check size={16} /> Added</> : <><ShoppingCart size={16} /> Add to cart{inCart(p.id) ? ` (${inCart(p.id)})` : ""}</>}
                        </button>
                      ) : (
                        <p className="mt-3 flex h-11 items-center justify-center rounded-lg bg-soft text-sm font-semibold text-muted">Out of stock</p>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setOpen(null)}>
          <div role="dialog" aria-label={open.name} className="relative max-h-[90vh] w-full max-w-2xl overflow-auto rounded-2xl bg-surface" onClick={(e) => e.stopPropagation()} data-testid="shop-detail">
            <button type="button" onClick={() => setOpen(null)} aria-label="Close" className="absolute right-3 top-3 rounded-lg p-2 text-muted hover:bg-soft">
              <X size={18} />
            </button>
            <div className="grid gap-5 p-6 sm:grid-cols-2">
              <div className="flex h-64 items-center justify-center rounded-xl bg-white p-4"><Photo p={open} /></div>
              <div className="flex flex-col">
                <p className="text-xs font-semibold text-muted">{open.category}</p>
                <h2 className="mt-1 pr-8 text-2xl font-black">{open.name}</h2>
                <div className="mt-2"><Price p={open} /></div>
                {open.description && <p className="mt-3 whitespace-pre-line text-sm leading-6 text-ink-2">{open.description}</p>}
                <div className="mt-auto pt-5">
                  {open.inStock ? (
                    <button type="button" onClick={() => addToCart(open)} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary text-sm font-bold text-on-primary hover:bg-primary-hover">
                      {added === open.id ? <><Check size={16} /> Added</> : <><ShoppingCart size={16} /> Add to cart</>}
                    </button>
                  ) : (
                    <p className="flex h-11 items-center justify-center rounded-lg bg-soft text-sm font-semibold text-muted">Out of stock</p>
                  )}
                  <Link href="/shop/cart" className="mt-2 block text-center text-sm font-semibold underline">Go to cart</Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
