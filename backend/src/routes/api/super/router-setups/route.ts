import { NextResponse } from "next/server";
import { isDenied, requireSuper } from "@/server/superGuard";
import { unfinishedRouterSetups } from "@/server/superStats";

// Super admin: router adds that were started but never finished, in every business.
export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  return NextResponse.json({ setups: unfinishedRouterSetups() });
}
