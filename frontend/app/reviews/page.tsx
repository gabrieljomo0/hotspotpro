import type { Metadata } from "next";

import { ReviewsPage } from "./ReviewsPage";

export const metadata: Metadata = { title: "Device ratings and reviews", description: "What installers say about routers, access points and other WiFi equipment: ratings, reviews and the problems they met.", alternates: { canonical: "/reviews" } };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const d = (await searchParams).device;
  return <ReviewsPage start={(Array.isArray(d) ? d[0] : d ?? "").slice(0, 80)} />;
}
