"use client";

import Link from "next/link";
import { ArrowLeft, ShoppingCart, UserRound, Wifi } from "lucide-react";

import { useCart } from "./shopCart";

/** The Shop's top bar: logo, back to home, and the cart with how many items are in it. */
export function ShopHeader() {
  const { count } = useCart();
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-surface">
      <div className="mx-auto flex h-20 max-w-[1300px] items-center gap-2 px-3 sm:gap-4 sm:px-5 lg:px-8">
        <Link href="/" className="flex items-center gap-2 sm:gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-on-primary"><Wifi className="h-6 w-6" /></span>
          <span>
            <span className="block text-xl font-bold leading-none">HotspotPro</span>
            <span className="mt-1 block text-xs text-muted">Shop</span>
          </span>
        </Link>
        <Link href="/" className="ml-auto hidden items-center gap-2 text-sm font-medium text-muted hover:underline sm:flex">
          <ArrowLeft size={16} /> Back to home
        </Link>
        <Link href="/shop/account" aria-label="My shop account" className="ml-auto inline-flex items-center gap-2 rounded-xl border border-line px-3 py-2.5 text-sm font-semibold hover:bg-soft sm:ml-2" data-testid="shop-account-link">
          <UserRound size={18} /> <span className="hidden sm:inline">Account</span>
        </Link>
        <Link
          href="/shop/cart"
          data-testid="shop-cart-link"
          className="relative inline-flex items-center gap-2 rounded-xl bg-primary px-3 py-2.5 sm:px-4 text-sm font-bold text-on-primary hover:bg-primary-hover"
        >
          <ShoppingCart size={18} /> Cart
          {count > 0 && (
            <span data-testid="shop-cart-count" className="grid h-5 min-w-5 place-items-center rounded-full bg-ink px-1.5 text-[11px] font-black text-surface">
              {count}
            </span>
          )}
        </Link>
      </div>
    </header>
  );
}
