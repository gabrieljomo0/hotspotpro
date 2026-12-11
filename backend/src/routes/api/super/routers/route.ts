import { NextResponse } from "next/server";
import { isDenied, requireSuper } from "@/server/superGuard";
import { routersAcrossPlatform, unfinishedRouterSetups } from "@/server/superStats";

// Super admin: every router in every business (live state, group, recent activity), plus router
// adds that were started but never finished. Read-only.
export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  return NextResponse.json({ routers: routersAcrossPlatform(), setups: unfinishedRouterSetups() });
}
