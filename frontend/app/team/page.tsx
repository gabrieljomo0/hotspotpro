import type { Metadata } from "next";

import { TeamSupport } from "./TeamSupport";

export const metadata: Metadata = { title: "Team & Support", description: "Reach the HotspotPro team for help with your WiFi hotspot." };

export default function TeamSupportPage() {
  return <TeamSupport />;
}
