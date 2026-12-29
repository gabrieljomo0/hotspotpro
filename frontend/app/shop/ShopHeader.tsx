"use client";

import Link from "next/link";
import { Search, ShoppingCart, UserRound, Wifi } from "lucide-react";

import { useCart } from "./shopCart";

/** The Shop's top bar: logo, search, account, and the cart with how many items are in it.
 *  On the shop itself the list follows the typing; from the cart or account, Enter opens the shop with the search. */
export function ShopHeader({ query, onQuery }: { query?: string; onQuery?: (q: string) => void }) {
  const { count } = useCart();
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-surface">
      <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 md:h-20 md:flex-nowrap md:gap-x-6 md:py-0 lg:px-8">
        <Link href="/" className="flex shrink-0 items-center gap-2 sm:gap-3" aria-label="HotspotPro home">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-on-primary"><Wifi className="h-6 w-6" /></span>
          <span>
            <span className="block text-xl font-bold leading-none">HotspotPro</span>
            <span className="mt-1 block text-xs text-muted">Shop</span>
          </span>
        </Link>
        <form action="/shop" role="search" onSubmit={(e) => { if (onQuery) { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); } }} className="order-last flex h-11 w-full items-center rounded-lg border border-line-strong bg-surface focus-within:border-focus md:order-none md:flex-1">
          <input
            type="search" name="q" aria-label="Search the shop" placeholder="Search routers, access points, brands" data-testid="shop-search"
            {...(onQuery ? { value: query ?? "", onChange: (e: React.ChangeEvent<HTMLInputElement>) => onQuery(e.target.value) } : {})}
            className="h-full min-w-0 flex-1 bg-transparent px-4 text-sm outline-none"
          />
          <button type="submit" aria-label="Search" className="grid h-full w-12 place-items-center rounded-r-[7px] bg-primary text-on-primary hover:bg-primary-hover"><Search size={18} /></button>
        </form>
        <Link href="/shop/account" aria-label="My shop account" className="ml-auto inline-flex shrink-0 items-center gap-2 rounded-lg px-2 py-2.5 text-sm font-semibold hover:bg-soft md:ml-0" data-testid="shop-account-link">
          <UserRound size={20} /> <span className="hidden sm:inline">Account</span>
        </Link>
        <Link href="/shop/cart" data-testid="shop-cart-link" aria-label="Cart" className="relative inline-flex shrink-0 items-center gap-2 rounded-lg px-2 py-2.5 text-sm font-semibold hover:bg-soft">
          <span className="relative">
            <ShoppingCart size={22} />
            {count > 0 && <span data-testid="shop-cart-count" className="absolute -right-2.5 -top-2.5 grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1 text-[11px] font-black text-on-primary">{count}</span>}
          </span>
          <span className="hidden pl-1 sm:inline">Cart</span>
        </Link>
      </div>
    </header>
  );
}
