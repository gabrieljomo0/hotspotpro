import { NextResponse } from "next/server";
import { removeExamples } from "@/server/examples";
import { forgetSiteUsage } from "@/server/siteUsage";
import { forgetSignals } from "@/server/wifiSignal";
import { isDenied, requireSuper } from "@/server/superGuard";
import { addAudit, clearTenant, deleteTenant, getTenant, listAccounts, type TenantRecord, withTenant } from "@/server/store";

// Super admin -> Clear accounts: { ids, what, confirm }
//   what: "history"  -> vouchers, sales, messages and logs go; routers, packages, agents and settings stay
//         "all"      -> as empty as on the day it signed up; the sign-in stays
//         "delete"   -> the business and its sign-in are gone
//         "examples" -> only the example agents early versions came with
//   confirm: the business name for one, or the word DELETE / CLEAR for several (not needed for "examples").
const WORDS = { history: "CLEAR", all: "CLEAR", delete: "DELETE", examples: "" } as const;
type What = keyof typeof WORDS;

export async function POST(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const body = (await request.json().catch(() => ({}))) as { ids?: unknown; what?: string; confirm?: string };
  const what = body.what as What;
  const ids = [...new Set(Array.isArray(body.ids) ? body.ids.map(String) : [])];
  if (!Object.hasOwn(WORDS, String(body.what)) || !ids.length) return NextResponse.json({ message: "Choose the accounts and what to clear." }, { status: 400 });
  const tenants = ids.map(getTenant).filter((t): t is TenantRecord => !!t);
  if (tenants.length !== ids.length) return NextResponse.json({ message: "One of these accounts no longer exists. Refresh the page." }, { status: 404 });

  if (what !== "examples") {
    const own = tenants.find((t) => t.ownerAccountId === guard.sub || listAccounts().some((a) => a.tenantId === t.id && a.role === "superadmin"));
    if (own) return NextResponse.json({ message: `"${own.name}" is a super admin's own business. It cannot be cleared or deleted here.` }, { status: 400 });
    const wanted = tenants.length === 1 ? tenants[0].name : WORDS[what];
    if ((body.confirm ?? "").trim() !== wanted.trim()) return NextResponse.json({ message: `Type ${wanted} exactly to confirm.` }, { status: 400 });
  }

  let usageLeft = false;
  for (const t of tenants) {
    if (what === "examples") {
      const count = withTenant(t.id, removeExamples);
      addAudit({ type: "examples", text: `${guard.email} removed ${count} example agent${count === 1 ? "" : "s"} from "${t.name}"`, tenantId: t.id, actor: guard.email });
      continue;
    }
    if (what === "delete") deleteTenant(t.id);
    else clearTenant(t.id, what);
    await forgetSiteUsage(t.id).catch((error) => { usageLeft = true; console.error("[clear] sites visited:", error); });
    await forgetSignals(t.id).catch((error) => { usageLeft = true; console.error("[clear] wifi signal:", error); });
    addAudit({
      type: what === "delete" ? "deleted" : "cleared",
      text: `${guard.email} ${what === "delete" ? `deleted "${t.name}" and all of its data` : what === "all" ? `cleared everything in "${t.name}"; its sign-in stays` : `cleared the vouchers, sales and messages of "${t.name}"`}`,
      tenantId: what === "delete" ? null : t.id,
      actor: guard.email,
    });
  }
  return NextResponse.json({ done: tenants.length, usageLeft });
}
