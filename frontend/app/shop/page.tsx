import type { Metadata } from "next";

import { fromBackend } from "@/lib/site";
import type { ShopData } from "./shopCart";
import { orderProducts } from "./shopList";
import { ShopPage } from "./ShopPage";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
/** Items sent with the page itself, so it opens with products on it and Google can read them. */
const FIRST = 20;

async function read(searchParams: Props["searchParams"]) {
  const params = await searchParams;
  const shop = await fromBackend<ShopData>("/api/shop");
  const asked = one(params.c);
  return { shop, query: one(params.q).slice(0, 80), category: shop?.categories?.includes(asked) ? asked : "All" };
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { category } = await read(searchParams);
  if (category !== "All") return { title: `${category} | Shop`, description: `${category} for WiFi hotspots, homes and offices in the HotspotPro shop.`, alternates: { canonical: `/shop?c=${encodeURIComponent(category)}` } };
  return { title: "Shop: routers, access points and networking gear", description: "Routers, access points, switches, cables, Starlink and CCTV for your WiFi hotspot, in the HotspotPro shop." };
}

export default async function Page({ searchParams }: Props) {
  const { shop, category, query } = await read(searchParams);
  const first = shop && shop.open ? { ...shop, partial: true, products: orderProducts(shop.products.filter((p) => category === "All" || p.category === category)).slice(0, FIRST) } : shop;
  return <ShopPage first={first} startCategory={category} startQuery={query} />;
}
