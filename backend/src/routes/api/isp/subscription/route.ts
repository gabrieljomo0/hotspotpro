import { NextResponse } from "next/server";
import { clientIp, limited } from "@/server/limit";
import { createSub, deleteSub, subView, updateSub } from "@/server/ispSubscriptions";
import { ownerTenant, subFrom } from "../access";

// An ISP subscription (Starlink account) that is paid through HotspotPro.
//   POST {providerId, accountNumber, accountEmail?, label?, name, phone, email?, monthlyBill, paidUntil}  add one
//        (signed in as a business owner: it belongs to the business)
//   GET  ?id=&k=   PUT {id, k, …}   DELETE ?id=&k=
const reply = (r: { error: string } | object) =>
  "error" in r ? NextResponse.json({ message: r.error }, { status: 400 }) : NextResponse.json(r, { headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  if (limited(`isp-add|${clientIp(request)}`, 10, 30 * 60 * 1000)) return NextResponse.json({ message: "Too many tries from here. Wait a few minutes." }, { status: 429 });
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  return reply(createSub(body, ownerTenant(request) ?? undefined));
}

export async function GET(request: Request) {
  const found = subFrom(request);
  if ("denied" in found) return found.denied;
  return reply({ sub: subView(found.sub) });
}

export async function PUT(request: Request) {
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const found = subFrom(request, body);
  if ("denied" in found) return found.denied;
  return reply(updateSub(found.sub, body));
}

export async function DELETE(request: Request) {
  const found = subFrom(request);
  if ("denied" in found) return found.denied;
  return reply(deleteSub(found.sub));
}
