import type { Metadata } from "next";

import { ShopPage } from "./ShopPage";

export const metadata: Metadata = { title: "Shop" };

export default function Page() {
  return <ShopPage />;
}
