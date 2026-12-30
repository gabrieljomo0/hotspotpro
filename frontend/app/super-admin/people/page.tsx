import { redirect } from "next/navigation";

// People is a tab of Businesses now; old links keep working.
export default function MovedPage() {
  redirect("/super-admin/businesses?tab=people");
}
