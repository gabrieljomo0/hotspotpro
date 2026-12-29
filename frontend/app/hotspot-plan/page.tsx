import type { Metadata } from "next";

import { HotspotPlan } from "./HotspotPlan";

export const metadata: Metadata = { title: "Hotspot Plan", description: "Plan your WiFi hotspot: choose the place, the number of users and the equipment, and get an estimate." };

export default function HotspotPlanPage() {
  return <HotspotPlan />;
}
