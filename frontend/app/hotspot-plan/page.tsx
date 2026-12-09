import type { Metadata } from "next";

import { HotspotPlan } from "./HotspotPlan";

export const metadata: Metadata = { title: "Hotspot Plan" };

export default function HotspotPlanPage() {
  return <HotspotPlan />;
}
