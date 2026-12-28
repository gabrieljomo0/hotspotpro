"use client";

// The public Shop: routers, access points, switches, cables and other networking gear the super admin
// lists under Super admin → Shop. Add to the cart, then order from the cart page: pay online
// (Paystack) or on delivery, and the order is shipped. Switched on or off under Super admin → Landing menu.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Check, Package, Plus, Search, ShoppingCart, X } from "lucide-react";

import { TowerLoading } from "@/components/TowerLoader";
import { ShopHeader } from "./ShopHeader";
import { dayText } from "@/lib/dates";
import { money, percentOff, saving, useCart, useShopProducts, type ShopProduct } from "./shopCart";

function Photo({ p, className = "" }: { p: ShopProduct; className?: string }) {
  return p.photoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={p.photoUrl} alt={p.name} className={`h-full w-full object-contain ${className}`} loading="lazy" />
  ) : (
    <Package size={40} className="text-faint" />
  );
}

function Price({ p }: { p: ShopProduct }) {
  if (p.soon) return <p className="text-base font-bold text-muted" data-testid="shop-soon">Price coming soon</p>;
  return (
    <div>
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-xl font-black text-ink">{money(p.price)}</span>
        {p.oldPrice && <span className="text-sm text-muted line-through">{money(p.oldPrice)}</span>}
      </p>
      {saving(p) > 0 && <p className="text-sm font-bold text-red-700" data-testid="shop-save">You save {money(saving(p))}</p>}
      {p.promoUntil && <p className="text-xs font-semibold text-muted">Offer ends {dayText(p.promoUntil)}</p>}
    </div>
  );
}

const StockTag = ({ p: { inStock, soon } }: { p: ShopProduct }) => soon ? null : (
  <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${inStock ? "bg-emerald-50 text-emerald-700" : "bg-soft text-muted"}`}>
    {inStock ? "In stock" : "Out of stock"}
  </span>
);

/** "Promo -20%" on the photo while an item costs less than before. */
const OffTag = ({ p }: { p: ShopProduct }) => percentOff(p) > 0 ? (
  <span className="absolute left-4 top-4 rounded-full bg-red-600 px-2.5 py-1 text-xs font-bold text-white" data-testid="shop-off">{p.promo ? "Promo " : ""}-{percentOff(p)}%</span>
) : null;

/** Items shown at first, and added by each "Show more". */
const PER_PAGE = 48;

export function ShopPage() {
  const shop = useShopProducts();
  const { lines, add } = useCart();
  const router = useRouter();
  const [category, setCategory] = useState("All");
  const [query, setQuery] = useState("");
  const [brand, setBrand] = useState("");
  const [offers, setOffers] = useState(false);
  const [open, setOpen] = useState<ShopProduct | null>(null);
  const [limit, setLimit] = useState(PER_PAGE);
  const [added, setAdded] = useState<string | null>(null);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (shop?.products ?? []).filter(
      (p) => (category === "All" || p.category === category) && (!brand || p.brand === brand) && (!offers || percentOff(p) > 0) && (!q || `${p.name} ${p.brand ?? ""} ${p.description} ${p.category}`.toLowerCase().includes(q)),
    ).sort((a, b) => Number(!!a.soon) - Number(!!b.soon) || Number(percentOff(b) > 0) - Number(percentOff(a) > 0)); // on sale first, promotions on top
  }, [shop, category, query, brand, offers]);
  const brands = useMemo(() => [...new Set((shop?.products ?? []).map((p) => p.brand).filter(Boolean))].sort() as string[], [shop]);
  const offerCount = (shop?.products ?? []).filter((p) => percentOff(p) > 0).length;

  function addToCart(p: ShopProduct) {
    add(p.id);
    setAdded(p.id);
    window.setTimeout(() => setAdded((cur) => (cur === p.id ? null : cur)), 1500);
  }
  const inCart = (id: string) => lines.find((l) => l.productId === id)?.qty ?? 0;
  /** Buy now: put it in the cart (if it isn't there yet) and go straight to checkout. */
  function buyNow(p: ShopProduct) {
    if (!inCart(p.id)) add(p.id);
    router.push("/shop/cart");
  }
  const countIn = (c: string) => (shop?.products ?? []).filter((p) => c === "All" || p.category === c).length;

  return (
    <main className="min-h-screen bg-surface text-ink">
      <ShopHeader />
      <section className="bg-soft py-10">
        <div className="mx-auto max-w-[1300px] px-5 lg:px-8">
          <p className="font-bold uppercase tracking-widest text-muted">Shop</p>
          <h1 className="mt-3 max-w-3xl text-4xl font-black leading-tight md:text-5xl">Networking gear for your hotspot</h1>
          <p className="mt-4 max-w-2xl text-lg leading-8 text-muted">
            Routers, access points, switches, cables and CCTV.{" "}
            {shop?.products.some((p) => !p.soon) && `Add what you need to your cart, pay ${shop.payPrompt || shop.payOnline || shop.payTo?.includes("momo") ? "with Mobile Money or " : shop.payTo?.length ? "by bank transfer or " : ""}on delivery, and we ship it to you.`}
          </p>
          {shop?.planOpen && (
            <Link href="/hotspot-plan" className="mt-5 inline-block text-sm font-bold underline">
              Not sure what you need? Get an estimate for your hotspot
            </Link>
          )}
        </div>
      </section>

      {shop === undefined ? (
        <div className="py-16"><TowerLoading label="Loading" /></div>
      ) : !shop || !shop.open ? (
        <p className="py-16 text-center text-muted" data-testid="shop-closed">The shop is closed right now. Please check back soon.</p>
      ) : (
        <div className="mx-auto max-w-[1300px] px-5 py-8 lg:px-8">
          {shop.offer && (
            <p className="mb-5 rounded-xl bg-tint px-4 py-3 text-sm" data-testid="shop-offer">
              <strong>{shop.offer.label}: {shop.offer.percent}% off</strong> when you order here{shop.offer.minTotal > 0 ? ` for ${money(shop.offer.minTotal)} or more` : ""}{shop.offer.until ? `, until ${dayText(shop.offer.until)}` : ""}. It comes off in your cart.
            </p>
          )}
          <div className="mb-6 flex flex-wrap items-center gap-2">
            {offerCount > 0 && (
              <button type="button" aria-pressed={offers} onClick={() => { setOffers(!offers); setLimit(PER_PAGE); }} data-testid="shop-offers" className={`rounded-full border px-4 py-2 text-sm font-bold ${offers ? "border-red-600 bg-red-600 text-white" : "border-red-600 text-red-700 hover:bg-red-50"}`}>Promotions {offerCount}</button>
            )}
            {["All", ...shop.categories].map((c) => (
              <button
                key={c}
                type="button"
                data-testid="shop-category"
                aria-pressed={category === c}
                onClick={() => { setCategory(c); setLimit(PER_PAGE); }}
                className={`rounded-full border px-4 py-2 text-sm font-semibold transition ${category === c ? "border-primary bg-tint text-ink ring-1 ring-primary" : "border-line text-ink-2 hover:border-line-strong"}`}
              >
                {c} {c !== "All" && <span className="text-xs text-muted">{countIn(c)}</span>}
              </button>
            ))}
            {brands.length > 1 && (
              <select aria-label="Brand" value={brand} onChange={(e) => { setBrand(e.target.value); setLimit(PER_PAGE); }} data-testid="shop-brand" className="h-10 rounded-lg border border-line bg-surface px-3 text-sm font-semibold sm:ml-auto">
                <option value="">Every brand</option>
                {brands.map((b) => <option key={b} value={b}>{b}</option>)}
              </select>
            )}
            <label className="flex h-10 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm">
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
              {shown.slice(0, limit).map((p) => (
                <article key={p.id} data-testid="shop-product" className="relative flex flex-col overflow-hidden rounded-2xl border border-line bg-surface p-3 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
                  <button type="button" onClick={() => setOpen(p)} className="flex h-52 items-center justify-center rounded-xl bg-white p-2" aria-label={`See ${p.name}`}>
                    <Photo p={p} />
                  </button>
                  <OffTag p={p} />
                  {p.inStock && (
                    <button
                      type="button"
                      onClick={() => addToCart(p)}
                      aria-label={`Add ${p.name} to cart`}
                      data-testid="shop-add"
                      className="absolute right-4 top-4 grid h-10 w-10 place-items-center rounded-full bg-primary text-on-primary shadow-md hover:bg-primary-hover"
                    >
                      {added === p.id ? <Check size={18} /> : <Plus size={20} />}
                    </button>
                  )}
                  <div className="flex flex-1 flex-col px-1 pt-4">
                    {p.brand && <span className="mb-1.5 w-fit rounded-full bg-tint px-2.5 py-1 text-xs font-semibold text-ink">{p.brand}</span>}
                    <button type="button" onClick={() => setOpen(p)} className="text-left text-lg font-bold leading-snug hover:underline">{p.name}</button>
                    <div className="mt-2"><Price p={p} /></div>
                    <div className="mt-2"><StockTag p={p} /></div>
                    {p.parts && <p className="mt-2 text-xs text-muted">{p.parts.map((x) => `${x.qty} × ${x.name}`).join(", ")}</p>}
                    {inCart(p.id) > 0 && <p className="mt-2 text-xs font-semibold text-muted">{inCart(p.id)} in your cart</p>}
                    <div className="mt-auto grid grid-cols-2 gap-2 pt-4">
                      <button
                        type="button"
                        disabled={!p.inStock}
                        onClick={() => buyNow(p)}
                        data-testid="shop-buy"
                        className="h-11 rounded-lg bg-primary text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-50"
                      >
                        Buy now
                      </button>
                      <button type="button" onClick={() => setOpen(p)} className="h-11 rounded-lg border border-line-strong text-sm font-bold hover:bg-soft" data-testid="shop-more">
                        Read more
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
          {shown.length > limit && (
            <div className="mt-8 text-center">
              <button type="button" onClick={() => setLimit(limit + PER_PAGE)} className="h-11 rounded-lg border border-line-strong px-6 text-sm font-bold hover:bg-soft" data-testid="shop-show-more">
                Show more ({shown.length - limit} left)
              </button>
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
                <p className="text-xs font-semibold text-muted">{[open.brand, open.category].filter(Boolean).join(" · ")}</p>
                <h2 className="mt-1 pr-8 text-2xl font-black">{open.name}</h2>
                <div className="mt-2"><Price p={open} /></div>
                <div className="mt-2"><StockTag p={open} /></div>
                {open.description && <p className="mt-3 whitespace-pre-line text-sm leading-6 text-ink-2">{open.description}</p>}
                {open.parts && (
                  <div className="mt-3 text-sm" data-testid="shop-parts">
                    <p className="font-bold">What&apos;s in the bundle</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-5 text-ink-2">{open.parts.map((x) => <li key={x.name}>{x.qty} × {x.name}</li>)}</ul>
                  </div>
                )}
                <div className="mt-auto pt-5">
                  {open.inStock ? (
                    <button type="button" onClick={() => addToCart(open)} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary text-sm font-bold text-on-primary hover:bg-primary-hover">
                      {added === open.id ? <><Check size={16} /> Added</> : <><ShoppingCart size={16} /> Add to cart</>}
                    </button>
                  ) : (
                    <p className="flex h-11 items-center justify-center rounded-lg bg-soft text-sm font-semibold text-muted">{open.soon ? "Not on sale yet" : "Out of stock"}</p>
                  )}
                  {open.inStock && (
                    <button type="button" onClick={() => buyNow(open)} className="mt-2 h-11 w-full rounded-lg border border-line-strong text-sm font-bold hover:bg-soft">Buy now</button>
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
