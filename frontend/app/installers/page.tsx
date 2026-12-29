import type { Metadata } from "next";

import { Installers } from "./Installers";

export const metadata: Metadata = { title: "Certified Installers", description: "Find a certified HotspotPro installer to set up your WiFi hotspot." };

export default function InstallersPage() {
  return <Installers />;
}
