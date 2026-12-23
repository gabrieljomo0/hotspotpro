import { backToShare, EXTRAS, giveExtra, pricing, setFreeAccess, takeExtra } from "@/server/pricing";
import { NextResponse } from "next/server";
import { forgetSiteUsage } from "@/server/siteUsage";
import { isDenied, requireSuper } from "@/server/superGuard";
import { agentsOf, businessPicture, paymentsOf, routersOf, salesDaysOf, sliceInfo, smsOf, tenantSummary } from "@/server/superStats";
import { addAudit, deleteTenant, getTenant, listAccounts, listAudit, updateTenant } from "@/server/store";

type Ctx = { params: Promise<{ id: string }> };

// Super admin: one business in full (owner, accounts, routers, payments, SMS, activity, saved data).
export async function GET(request: Request, { params }: Ctx) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const { id } = await params;
  const tenant = getTenant(id);
  if (!tenant) return NextResponse.json({ message: "No such business." }, { status: 404 });
  return NextResponse.json({
    tenant: tenantSummary(tenant),
    accounts: listAccounts()
      .filter((a) => a.tenantId === id)
      .map((a) => ({ id: a.id, email: a.email, name: a.name ?? "", role: a.role, createdAt: a.createdAt, lastLoginAt: a.lastLoginAt ?? null })),
    routers: routersOf(id),
    agents: agentsOf(id),
    // Enough history for the period picker on the Money and Activity tabs.
    payments: paymentsOf(id, 500),
    salesDays: salesDaysOf(id),
    sms: smsOf(id, 30),
    activity: listAudit(300, id),
    data: sliceInfo(id),
    ...businessPicture(id),
  });
}

// Suspend / reactivate, rename, or write a private note: { status?, reason?, name?, notes? }
export async function PATCH(request: Request, { params }: Ctx) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const { id } = await params;
  const tenant = getTenant(id);
  if (!tenant) return NextResponse.json({ message: "No such business." }, { status: 404 });
  const body = (await request.json().catch(() => ({}))) as { status?: string; reason?: string; name?: string; notes?: string; plan?: string; poweredBy?: { show?: boolean; name?: string } | null; billPlan?: string; extra?: { key?: string; on?: boolean }; freeAccess?: boolean };

  if (body.status === "suspended" || body.status === "active") {
    if (body.status === "suspended" && tenant.ownerAccountId === guard.sub) {
      return NextResponse.json({ message: "You cannot suspend your own business." }, { status: 400 });
    }
    updateTenant(id, {
      status: body.status,
      suspendedAt: body.status === "suspended" ? new Date().toISOString() : undefined,
      suspendedReason: body.status === "suspended" ? (body.reason ?? "").trim() || undefined : undefined,
    });
    addAudit({
      type: body.status === "suspended" ? "suspended" : "reactivated",
      text: `${guard.email} ${body.status === "suspended" ? "suspended" : "reactivated"} "${tenant.name}"${body.reason ? `: ${body.reason}` : ""}`,
      tenantId: id,
      actor: guard.email,
    });
  }
  if (typeof body.name === "string" && body.name.trim()) updateTenant(id, { name: body.name.trim() });
  if (typeof body.notes === "string") updateTenant(id, { notes: body.notes.slice(0, 4000) });
  if (body.poweredBy !== undefined) {
    const next = body.poweredBy === null ? null : { show: body.poweredBy.show !== false, name: String(body.poweredBy.name ?? "").replace(/[\u0000-\u001f<>]/g, " ").trim().slice(0, 60) };
    updateTenant(id, { poweredByOverride: next });
    addAudit({
      type: "branding",
      text: next === null
        ? `${guard.email} let "${tenant.name}" use its own "Powered by" setting again`
        : `${guard.email} set "${tenant.name}" portals to ${next.show ? "show “Powered by Great PJ Enterprise”" : next.name ? `“Powered by ${next.name}”` : "no Powered by line"}`,
      tenantId: id,
      actor: guard.email,
    });
  }
  if (body.billPlan === "flat" || body.billPlan === "percent") {
    const p = pricing();
    if (body.billPlan === "flat" ? !p.flatOn : !p.percentOn) return NextResponse.json({ message: "That way to pay is switched off under Receive payments." }, { status: 400 });
    if (body.billPlan === "percent") backToShare(id);
    else updateTenant(id, { billPlan: "flat" });
    addAudit({ type: "plan", text: `${guard.email} moved "${tenant.name}" to the ${body.billPlan === "flat" ? "flat fee" : "share of sales"}`, tenantId: id, actor: guard.email });
  }
  if (typeof body.freeAccess === "boolean" && body.freeAccess !== !!tenant.freeAccess) {
    setFreeAccess(id, body.freeAccess, guard.email);
    addAudit({ type: "access", text: `${guard.email} ${body.freeAccess ? `gave "${tenant.name}" free access: no subscription to pay` : `ended free access for "${tenant.name}": it pays the subscription again`}`, tenantId: id, actor: guard.email });
  }
  const extra = EXTRAS.find((e) => e.key === body.extra?.key);
  if (extra) {
    if (body.extra!.on) giveExtra(id, extra.key, 0);
    else takeExtra(id, extra.key);
    addAudit({ type: "plan", text: `${guard.email} ${body.extra!.on ? "gave" : "took"} "${tenant.name}" ${body.extra!.on ? "" : "back "}${extra.label}`, tenantId: id, actor: guard.email });
  }
  if (body.plan === "Pro" || body.plan === "Standard") {
    updateTenant(id, { plan: body.plan });
    addAudit({ type: "plan", text: `${guard.email} set "${tenant.name}" to the ${body.plan} plan`, tenantId: id, actor: guard.email });
  }
  return NextResponse.json({ tenant: tenantSummary(getTenant(id)!) });
}

// Permanently delete a business and ALL its data. The body must repeat the business name: { confirm }.
export async function DELETE(request: Request, { params }: Ctx) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const { id } = await params;
  const tenant = getTenant(id);
  if (!tenant) return NextResponse.json({ message: "No such business." }, { status: 404 });
  if (tenant.ownerAccountId === guard.sub || listAccounts().some((a) => a.tenantId === id && a.id === guard.sub)) {
    return NextResponse.json({ message: "You cannot delete your own business." }, { status: 400 });
  }
  const body = (await request.json().catch(() => ({}))) as { confirm?: string };
  if ((body.confirm ?? "").trim() !== tenant.name) {
    return NextResponse.json({ message: "Type the business name exactly to confirm." }, { status: 400 });
  }
  deleteTenant(id);
  await forgetSiteUsage(id).catch((error) => console.error("[delete] sites visited:", error));
  addAudit({ type: "deleted", text: `${guard.email} deleted "${tenant.name}" and all of its data`, tenantId: null, actor: guard.email });
  return NextResponse.json({ success: true });
}
