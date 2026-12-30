import { redirect } from "next/navigation";

// Contacts are part of Businesses -> People now; old links keep working.
export default function MovedPage() {
  redirect("/super-admin/businesses?tab=people");
}
