import { blockScript } from "@/server/siteBlock";
import { currentTenantId } from "@/server/store";
import { findRouterByToken } from "@/server/provision";

// The router's site-blocking file (see server/siteBlock.ts). Fetched by the router itself when its marker is out of date.
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const router = findRouterByToken(token);
  if (!router) return new Response("unknown\n", { status: 404 });
  return new Response(blockScript(currentTenantId(), router.ip), { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}
