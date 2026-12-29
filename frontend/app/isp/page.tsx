import type { Metadata } from "next";

import { IspPage } from "./IspPage";

export const metadata: Metadata = { title: "ISP subscription", description: "Pay your internet provider's bill through HotspotPro." };

export default function Page() {
  return <IspPage />;
}
