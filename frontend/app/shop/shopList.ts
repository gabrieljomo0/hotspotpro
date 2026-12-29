// The Shop's items and the order they are shown in, used by the page on the server and in the browser.

export type ShopProduct = {
  id: string; name: string; category: string; brand?: string; price: number; oldPrice?: number;
  description: string; photoUrl: string; inStock: boolean;
  /** Its price is not set yet: shown, but not for sale. */
  soon?: boolean;
  /** A promotion is running (price is the promotion price), and its last day. */
  promo?: boolean; promoUntil?: string;
  /** What is in a bundle. */
  parts?: { name: string; qty: number }[];
};
export type ShopOffer = { label: string; percent: number; minTotal: number; until?: string };
/** Whole percent off the old price (0 = none). */
export const percentOff = (p: ShopProduct) => (!p.soon && p.oldPrice && p.oldPrice > p.price ? Math.round((1 - p.price / p.oldPrice) * 100) : 0);
/** What a buyer saves on one, in money. */
export const saving = (p: ShopProduct) => (percentOff(p) > 0 ? Math.round((p.oldPrice! - p.price) * 100) / 100 : 0);

export type ShopSort = "best" | "low" | "high" | "name";

/** On sale first with promotions on top (best), or by price or name. Items without a price come last. */
export function orderProducts(list: ShopProduct[], sort: ShopSort = "best") {
  const by = {
    best: (a: ShopProduct, b: ShopProduct) => Number(percentOff(b) > 0) - Number(percentOff(a) > 0),
    low: (a: ShopProduct, b: ShopProduct) => a.price - b.price,
    high: (a: ShopProduct, b: ShopProduct) => b.price - a.price,
    name: (a: ShopProduct, b: ShopProduct) => a.name.localeCompare(b.name),
  }[sort];
  return [...list].sort((a, b) => (sort === "name" ? 0 : Number(!!a.soon) - Number(!!b.soon)) || by(a, b));
}
