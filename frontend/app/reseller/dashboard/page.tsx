import { redirect } from "next/navigation";

// The old reseller mock-up ran on sample data. Business owners use the real dashboard.
export default function Page() {
  redirect("/dashboards");
}
