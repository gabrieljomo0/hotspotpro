"use client";

// The public Shop: routers, access points, switches, cables and other networking gear the super admin
// lists under Super admin → Shop. More items come up while scrolling, until the last one. Add to the cart, then
// order from the cart page: pay online (Paystack) or on delivery, and the order is shipped.
// Switched on or off under Super admin → Landing page.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ArrowUp, Check, LayoutGrid, MessageCircle, ShoppingCart, Truck, Wallet, X } from "lucide-react";

import { dayText } from "@/lib/dates";
import { useSupport, waNumber } from "@/lib/useSupport";
import { CardShapes, Photo, Price, ProductCard, SHOP_GRID, StockTag } from "./ProductCard";
import { ShopHeader } from "./ShopHeader";
import { money, percentOff, useCart, useShopProducts, type ShopData, type ShopProduct } from "./shopCart";
import { orderProducts, type ShopSort } from "./shopList";
import { useMoreOnScroll } from "./useMoreOnScroll";

/** Items added each time the end of the list is reached. */
const STEP = 20;
const picker = "h-10 rounded-lg border border-line-strong bg-surface px-3 text-sm font-semibold";

export function ShopPage({ first, startCategory = "All", startQuery = "" }: { first?: ShopData | null; startCategory?: string; startQuery?: string }) {
  const shop = useShopProducts(first);
  const { lines, add } = useCart();
  const router = useRouter();
  const { whatsapp } = useSupport();
  const [category, setCategory] = useState(startCategory);
  const [query, setQuery] = useState(startQuery);
  const [brand, setBrand] = useState("");
  const [offers, setOffers] = useState(false);
  const [sort, setSort] = useState<ShopSort>("best");
  const [open, setOpen] = useState<ShopProduct | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const [deep, setDeep] = useState(false);

  const all = useMemo(() => shop?.products ?? [], [shop]);
  const full = !!shop && !shop.partial;
  const shown = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return orderProducts(all.filter((p) => {
      if ((category !== "All" && p.category !== category) || (brand && p.brand !== brand) || (offers && percentOff(p) <= 0)) return false;
      const text = `${p.name} ${p.brand ?? ""} ${p.description} ${p.category}`.toLowerCase();
      return words.every((w) => text.includes(w));
    }), sort);
  }, [all, category, query, brand, offers, sort]);
  const { limit, more, end, restart } = useMoreOnScroll(shown.length, STEP);

  // One picture and the number of items for each category.
  const tiles = useMemo(() => (shop?.categories ?? []).map((name) => {
    const mine = all.filter((p) => p.category === name);
    return { name, count: mine.length, sample: mine.find((p) => p.photoUrl) };
  }), [shop, all]);
  const brands = useMemo(() => [...new Set(all.filter((p) => category === "All" || p.category === category).map((p) => p.brand).filter(Boolean))].sort() as string[], [all, category]);
  const selling = all.some((p) => !p.soon);
  const offerCount = all.filter((p) => percentOff(p) > 0).length;
  const showcase = useMemo(() => tiles.filter((t) => t.sample).slice(0, 3).map((t) => t.sample!), [tiles]);
  const alike = open ? all.filter((p) => p.id !== open.id && p.category === open.category && p.photoUrl).sort((a, b) => Number(b.brand === open.brand) - Number(a.brand === open.brand)).slice(0, 4) : [];

  // The address follows the category and the search, so a link to it opens the same list.
  useEffect(() => {
    const t = window.setTimeout(() => {
      const q = new URLSearchParams();
      if (category !== "All") q.set("c", category);
      if (query.trim()) q.set("q", query.trim());
      const url = `/shop${q.size ? `?${q}` : ""}`;
      if (url !== window.location.pathname + window.location.search) window.history.replaceState(null, "", url);
    }, 400);
    return () => window.clearTimeout(t);
  }, [category, query]);

  useEffect(() => {
    const onScroll = () => setDeep(window.scrollY > 1200);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(null); };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
  }, [open]);

  /** Any change of the list starts it from the top again. */
  function pick(change: () => void) {
    change();
    restart();
  }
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
  const payWays = shop ? (shop.payPrompt || shop.payOnline || shop.payTo?.includes("momo") ? "Mobile Money or on delivery" : shop.payTo?.length ? "Bank transfer or on delivery" : "Pay on delivery") : "";
  const filtered = category !== "All" || !!query.trim() || !!brand || offers;

  return (
    <main className="min-h-screen bg-soft text-ink">
      <ShopHeader query={query} onQuery={(q) => pick(() => setQuery(q))} />

      {shop === undefined ? (
        <div className="mx-auto max-w-[1400px] px-4 py-8 lg:px-8"><div className={SHOP_GRID}><CardShapes n={10} /></div></div>
      ) : !shop || !shop.open ? (
        <p className="py-24 text-center text-muted" data-testid="shop-closed">The shop is closed right now. Please check back soon.</p>
      ) : (
        <div className="mx-auto max-w-[1400px] px-4 py-5 lg:px-8">
          {!query.trim() && <section className="mb-5 grid items-center gap-6 overflow-hidden rounded-2xl bg-ink p-6 text-white sm:p-10 lg:grid-cols-[3fr_2fr]">
            <div>
              <h1 className="max-w-xl text-3xl font-black leading-tight sm:text-4xl lg:text-5xl">Networking gear for your hotspot</h1>
              <p className="mt-3 max-w-lg text-white/75">{shop.categories.length > 4 ? "Routers, access points, switches, cables and CCTV in one place." : "Everything for your WiFi in one place."}</p>
              <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3 text-sm font-semibold">
                {shop.planOpen && <Link href="/hotspot-plan" className="rounded-lg bg-primary px-5 py-3 font-bold text-on-primary hover:bg-primary-hover">Get an estimate for your hotspot</Link>}
                {selling && <span className="inline-flex items-center gap-2"><Truck size={18} /> Delivered to you</span>}
                {selling && <span className="inline-flex items-center gap-2"><Wallet size={18} /> {payWays}</span>}
              </div>
            </div>
            {showcase.length === 3 && (
              <div className="hidden grid-cols-3 gap-3 lg:grid" aria-hidden>
                {showcase.map((p) => <span key={p.id} className="flex aspect-square items-center justify-center rounded-xl bg-white p-3"><Photo p={p} /></span>)}
              </div>
            )}
          </section>}

          {shop.offer && (
            <p className="mb-5 rounded-xl bg-tint px-4 py-3 text-sm" data-testid="shop-offer">
              <strong>{shop.offer.label}: {shop.offer.percent}% off</strong> when you order here{shop.offer.minTotal > 0 ? ` for ${money(shop.offer.minTotal)} or more` : ""}{shop.offer.until ? `, until ${dayText(shop.offer.until)}` : ""}. It comes off in your cart.
            </p>
          )}

          <nav aria-label="Categories" className="flex snap-x gap-3 overflow-x-auto p-0.5 pb-3 max-md:[scrollbar-width:none]">
            {[{ name: "All", count: all.length, sample: undefined }, ...tiles].map((t) => (
              <a
                key={t.name}
                href={t.name === "All" ? "/shop" : `/shop?c=${encodeURIComponent(t.name)}`}
                aria-current={category === t.name ? "true" : undefined}
                data-testid="shop-category"
                onClick={(e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); pick(() => { setCategory(t.name); setBrand(""); }); }}
                className={`flex w-28 shrink-0 snap-start flex-col items-center rounded-xl border bg-surface p-2 text-center transition sm:w-32 ${category === t.name ? "border-primary ring-2 ring-primary" : "border-line hover:border-line-strong"}`}
              >
                <span className="flex h-16 w-full items-center justify-center rounded-lg bg-white p-1">{t.sample ? <Photo p={t.sample} size={26} /> : <LayoutGrid size={26} className="text-[#737373]" />}</span>
                <span className="mt-2 line-clamp-2 text-xs font-bold leading-4">{t.name === "All" ? "All items" : t.name}</span>
                {full && <span className="text-[11px] text-muted">{t.count}</span>}
              </a>
            ))}
          </nav>

          <div className="mb-4 mt-3 flex flex-wrap items-center gap-2">
            <h2 className="mr-auto w-full text-lg font-black sm:w-auto">
              {category === "All" ? (query.trim() ? `Results for "${query.trim()}"` : "All items") : category}
              {full && <span className="ml-2 text-sm font-normal text-muted" data-testid="shop-count">{shown.length} {shown.length === 1 ? "item" : "items"}</span>}
            </h2>
            {offerCount > 0 && <button type="button" aria-pressed={offers} onClick={() => pick(() => setOffers(!offers))} data-testid="shop-offers" className={`h-10 rounded-lg border px-3 text-sm font-bold ${offers ? "border-red-600 bg-red-600 text-white" : "border-red-600 bg-surface text-red-700"}`}>Promotions {offerCount}</button>}
            {(brands.length > 1 || brand) && (
              <select aria-label="Brand" value={brand} onChange={(e) => { const v = e.target.value; pick(() => setBrand(v)); }} data-testid="shop-brand" className={picker}>
                <option value="">Every brand</option>
                {brands.map((b) => <option key={b} value={b}>{b}</option>)}
              </select>
            )}
            <select aria-label="Sort" value={sort} onChange={(e) => { const v = e.target.value as ShopSort; pick(() => setSort(v)); }} data-testid="shop-sort" className={picker}>
              <option value="best">Recommended</option>
              {selling && <option value="low">Price: low to high</option>}
              {selling && <option value="high">Price: high to low</option>}
              <option value="name">Name: A to Z</option>
            </select>
          </div>

          {shown.length === 0 ? (
            full ? (
              <div className="rounded-xl border border-line bg-surface px-5 py-16 text-center text-muted" data-testid="shop-empty">
                <p>{all.length === 0 ? "New stock is on the way. Please check back soon." : "Nothing matches. Try another word or category."}</p>
                {all.length > 0 && filtered && <button type="button" onClick={() => pick(() => { setCategory("All"); setQuery(""); setBrand(""); setOffers(false); })} className="mt-4 h-10 rounded-lg border border-line-strong px-4 text-sm font-bold text-ink hover:bg-soft">Show everything</button>}
              </div>
            ) : <div className={SHOP_GRID}><CardShapes n={10} /></div>
          ) : (
            <div className={SHOP_GRID} data-testid="shop-grid">
              {shown.slice(0, limit).map((p, i) => <ProductCard key={p.id} p={p} late={(i % STEP) * 25} inCart={inCart(p.id)} added={added === p.id} onOpen={() => setOpen(p)} onAdd={() => addToCart(p)} />)}
              {(more || !full) && <CardShapes />}
            </div>
          )}
          <div ref={end} data-testid="shop-end" className="h-px" />
          {full && !more && shown.length > STEP && <p className="pt-8 text-center text-sm text-muted" data-testid="shop-all-seen">You have seen all {shown.length} items.</p>}
        </div>
      )}

      <footer className="mt-10 bg-ink text-white">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-x-8 gap-y-3 px-4 py-8 text-sm lg:px-8">
          <p className="text-white/70">© {new Date().getFullYear()} HotspotPro Shop</p>
          <nav aria-label="Shop links" className="flex flex-wrap gap-x-6 gap-y-2">
            <Link href="/" className="hover:underline">HotspotPro home</Link>
            <Link href="/shop/account" className="hover:underline">My orders</Link>
            <Link href="/privacy" className="hover:underline">Privacy</Link>
            <Link href="/terms" className="hover:underline">Terms</Link>
          </nav>
        </div>
      </footer>

      {deep && !open && (
        <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} aria-label="Back to top" data-testid="shop-top" className="fixed bottom-5 right-5 z-30 grid h-12 w-12 place-items-center rounded-full bg-ink text-white shadow-lg"><ArrowUp size={20} /></button>
      )}

      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4" onClick={() => setOpen(null)}>
          <div role="dialog" aria-modal="true" aria-label={open.name} className="relative max-h-[92vh] w-full max-w-4xl overflow-auto rounded-t-2xl bg-surface sm:rounded-2xl" onClick={(e) => e.stopPropagation()} data-testid="shop-detail">
            <button type="button" autoFocus onClick={() => setOpen(null)} aria-label="Close" className="absolute right-3 top-3 z-10 rounded-full bg-surface p-2 text-ink shadow hover:bg-soft"><X size={18} /></button>
            <div className="grid gap-6 p-5 sm:grid-cols-2 sm:p-8">
              <div className="flex h-64 items-center justify-center rounded-xl border border-line bg-white p-5 sm:h-96"><Photo p={open} size={64} /></div>
              <div className="flex flex-col">
                <p className="pr-10 text-xs font-semibold text-muted">{[open.brand, open.category].filter(Boolean).join(" · ")}</p>
                <h2 className="mt-1 text-2xl font-black leading-tight">{open.name}</h2>
                <div className="mt-3"><Price p={open} big /></div>
                <div className="mt-1"><StockTag p={open} /></div>
                {open.description && <p className="mt-4 whitespace-pre-line text-sm leading-6 text-ink-2">{open.description}</p>}
                {open.parts && (
                  <div className="mt-4 text-sm" data-testid="shop-parts">
                    <p className="font-bold">What&apos;s in the bundle</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-5 text-ink-2">{open.parts.map((x) => <li key={x.name}>{x.qty} × {x.name}</li>)}</ul>
                  </div>
                )}
                <div className="mt-auto space-y-2 pt-6">
                  {open.inStock ? (
                    <>
                      <button type="button" onClick={() => addToCart(open)} className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-primary text-sm font-bold text-on-primary hover:bg-primary-hover">
                        {added === open.id ? <><Check size={16} /> Added</> : <><ShoppingCart size={16} /> Add to cart</>}
                      </button>
                      <button type="button" onClick={() => buyNow(open)} data-testid="shop-buy" className="h-12 w-full rounded-lg border border-line-strong text-sm font-bold hover:bg-soft">Buy now</button>
                    </>
                  ) : (
                    <p className="flex h-12 items-center justify-center rounded-lg bg-soft text-sm font-semibold text-muted">{open.soon ? "Not on sale yet" : "Out of stock"}</p>
                  )}
                  {whatsapp && (
                    <a href={`https://wa.me/${waNumber(whatsapp)}?text=${encodeURIComponent(`Hello, I would like to ask about: ${open.name}`)}`} target="_blank" rel="noreferrer" className="flex h-12 w-full items-center justify-center gap-2 rounded-lg border border-line-strong text-sm font-bold hover:bg-soft"><MessageCircle size={16} /> Ask about it on WhatsApp</a>
                  )}
                </div>
              </div>
              {alike.length > 0 && (
                <div className="sm:col-span-2">
                  <h3 className="font-black">More in {open.category}</h3>
                  <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {alike.map((p) => (
                      <button key={p.id} type="button" onClick={(e) => { setOpen(p); e.currentTarget.closest("[role=dialog]")?.scrollTo({ top: 0 }); }} className="rounded-xl border border-line p-2 text-left hover:border-line-strong">
                        <span className="flex h-24 items-center justify-center rounded-lg bg-white p-1"><Photo p={p} /></span>
                        <span className="mt-2 line-clamp-2 text-xs font-semibold leading-4">{p.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
