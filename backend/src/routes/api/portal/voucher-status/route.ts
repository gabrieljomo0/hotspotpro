import { NextResponse } from "next/server";
import { atLimit, clientIp, crowdLimited, limited } from "@/server/limit";
import {
  findPackageByName,
  findVoucher,
  slowSpeed,
  voucherAllowedOnRouter,
  voucherCountFrom,
  voucherLimitBy,
} from "@/server/packages";
import { voucherLeft } from "@/server/runningOut";
import { findRouterByToken } from "@/server/provision";
import { holderOf, partsOf } from "@/server/voucherJoin";
import { moveCodeFor } from "@/server/voucherMove";

// Public, read only: what a voucher gives and how much is left, for the "You're connected" page
// customers see after logging in. It never changes the voucher or the router. The voucher code is the
// proof (as at login); the password and anything about the business stay out of the answer.
//   POST { username }  header x-hsp-rt: <router token>
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { username?: string; mac?: string };
  const wrong = `vst-wrong|${clientIp(request)}`;
  if (atLimit(wrong, 60, 60_000) || crowdLimited("vst", request, body.username, 30, 1200)) {
    return NextResponse.json({ ok: false, message: "Too many checks. Wait a minute." }, { status: 429 });
  }
  const token = (request.headers.get("x-hsp-rt") || "").trim();
  const router = token ? findRouterByToken(token) : null;
  const code = String(body.username ?? "").trim().slice(0, 64);
  // One that was added to another: the total is on that one.
  const typed = code ? findVoucher(code) : null;
  const v = holderOf(typed);
  if (!router || !typed || !v || !voucherAllowedOnRouter(v.batchId, v.packageName, router.ip)) {
    limited(wrong, 60, 60_000);
    return NextResponse.json({ ok: false, message: "We could not find this voucher on this WiFi." }, { status: 404 });
  }
  const pkg = findPackageByName(v.packageName);
  if (!pkg) return NextResponse.json({ ok: false, message: "This voucher's package was removed." }, { status: 404 });

  const limitBy = voucherLimitBy(v);
  const countFrom = voucherCountFrom(v);
  const { durationSeconds, dataCapBytes, bytesUsed, bytesLeft, secondsLeft, endsAtMs, finished } = voucherLeft(v, pkg);

  return NextResponse.json(
    {
      ok: true,
      code: typed.code,
      packageName: pkg.name,
      // More than one package on it: what each gave.
      parts: partsOf(v, pkg),
      speedDownMbps: pkg.downloadMbps || null,
      speedUpMbps: pkg.uploadMbps || null,
      devices: v.devices ?? pkg.devices ?? 1,
      limitBy,
      countFrom,
      durationSeconds: limitBy === "data" ? null : durationSeconds,
      dataCapBytes,
      bytesUsed,
      bytesLeft,
      secondsLeft,
      endsAtMs,
      activatedAtMs: v.activatedAtMs ?? null,
      finished,
      // Speed after the data is used up; null: the internet stops then.
      slowMbps: slowSpeed(v, pkg)?.down ?? null,
      // Only for the phone that has the voucher: its address is the proof.
      moveCode: v.boundMac && !finished ? moveCodeFor(v, String(body.mac ?? "").slice(0, 40)) : null,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
