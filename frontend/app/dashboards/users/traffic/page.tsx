import { redirect } from "next/navigation";

// Per-website traffic needs the router to report site names, which it does not do yet.
// Old links land on Active Users.
export default function Page() {
  redirect("/dashboards/users");
}
