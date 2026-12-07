import { redirect } from "next/navigation";

// Not connected to the routers yet, so it is not offered. Old links land on Active Users.
export default function Page() {
  redirect("/dashboards/users");
}
