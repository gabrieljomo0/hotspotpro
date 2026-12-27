import { redirect } from "next/navigation";

// Unfinished routers are a list inside Routers now; old links still get there.
export default function UnfinishedRoutersPage() {
  redirect("/super-admin/routers?show=unfinished");
}
