import { redirect } from "next/navigation";

// Network is part of Routers now; old links (also in alert emails) keep working, with the router they ask for.
export default async function MovedPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { tenant, ip } = await searchParams;
  redirect(typeof tenant === "string" && typeof ip === "string" ? `/super-admin/routers?tenant=${encodeURIComponent(tenant)}&ip=${encodeURIComponent(ip)}` : "/super-admin/routers");
}
