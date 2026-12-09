import type { Metadata } from "next";

import { Installers } from "./Installers";

export const metadata: Metadata = { title: "Certified Installers" };

export default function InstallersPage() {
  return <Installers />;
}
