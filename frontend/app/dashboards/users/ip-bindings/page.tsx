import { redirect } from "next/navigation";

// IP binding now lives under Configuration. Old links land there.
export default function Page() {
  redirect("/dashboards/configuration/ip-binding");
}
