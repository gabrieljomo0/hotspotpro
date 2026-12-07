import { redirect } from "next/navigation";

// Mobile Money for customers is set up in Settings → Payments (Hubtel). Old links land there.
export default function Page() {
  redirect("/dashboards/settings/payments");
}
