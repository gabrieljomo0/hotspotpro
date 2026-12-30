import { redirect } from "next/navigation";

// Clearing and deleting accounts is under the three dots of a business now; old links keep working.
export default function MovedPage() {
  redirect("/super-admin/businesses");
}
