import type { Metadata } from "next";

import { IspPage } from "./IspPage";

export const metadata: Metadata = { title: "ISP subscription" };

export default function Page() {
  return <IspPage />;
}
