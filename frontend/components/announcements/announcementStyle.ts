// How each kind of announcement looks (Super admin → Announcements), shared by the live display
// (AnnouncementBar) and the preview on the super admin page.

import { AlertTriangle, Megaphone, Sparkles, Wrench, type LucideIcon } from "lucide-react";

export type AnnouncementKind = "info" | "advert" | "alert" | "maintenance";
export type AnnouncementDisplay = "strip" | "popup" | "corner";

export const KIND_OPTIONS: { value: AnnouncementKind; label: string; hint: string }[] = [
  { value: "info", label: "Information", hint: "News, updates, training" },
  { value: "advert", label: "Advert / offer", hint: "Promote a product or a discount" },
  { value: "alert", label: "Alert", hint: "Something urgent people must know" },
  { value: "maintenance", label: "Maintenance", hint: "Planned downtime or slow service" },
];

export const DISPLAY_OPTIONS: { value: AnnouncementDisplay; label: string; hint: string }[] = [
  { value: "strip", label: "Strip across the top", hint: "A thin bar above the page. Quiet." },
  { value: "popup", label: "Pop-up in the middle", hint: "Covers the page until it is closed. For things people must see." },
  { value: "corner", label: "Card in the corner", hint: "A small card at the bottom right. Good for adverts." },
];

/** Colours (strip/card background + text) and icon for each kind. Info on dashboards uses the soft tint. */
export function kindStyle(kind: AnnouncementKind | undefined, onDashboard = false): { box: string; accent: string; icon: LucideIcon } {
  switch (kind) {
    case "advert":
      return { box: "bg-[#6d28d9] text-white", accent: "bg-[#6d28d9] text-white", icon: Sparkles };
    case "alert":
      return { box: "bg-[#b91c1c] text-white", accent: "bg-[#b91c1c] text-white", icon: AlertTriangle };
    case "maintenance":
      return { box: "bg-[#f59e0b] text-[#1f1300]", accent: "bg-[#f59e0b] text-[#1f1300]", icon: Wrench };
    default:
      return {
        box: onDashboard ? "border-b border-tint-line bg-tint text-ink" : "bg-primary text-on-primary",
        accent: "bg-primary text-on-primary",
        icon: Megaphone,
      };
  }
}
