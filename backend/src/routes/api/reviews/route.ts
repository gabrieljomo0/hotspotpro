import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { listReviews, publicReviews, removeOwnReview, reviewerName, reviewsOpen, saveReview } from "@/server/deviceReviews";
import { clientIp, limited } from "@/server/limit";
import { shopNames } from "@/server/shop";

// Public GET: rated devices with their reviews. Signed in as an account owner: also their own reviews and the
// devices to choose from. POST { device, stars, text } writes one, DELETE ?id= takes their own away.
function owner(request: Request) {
  const session = sessionFromRequest(request);
  return session && session.role === "admin" && !session.st && !session.ro && session.via !== "installer" ? session : null;
}
const signIn = () => NextResponse.json({ message: "Sign in to your HotspotPro account first." }, { status: 401 });

export async function GET(request: Request) {
  const open = reviewsOpen();
  const session = open ? owner(request) : null;
  return NextResponse.json({
    open, devices: publicReviews(),
    me: session ? {
      name: reviewerName(session.sub),
      reviews: listReviews().filter((r) => r.accountId === session.sub).map(({ id, device, stars, text, status, createdAt }) => ({ id, device, stars, text, status, at: createdAt })),
      choices: shopNames().filter((p) => p.category !== "Bundles").map((p) => p.name),
    } : null,
  }, { headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request) {
  const session = owner(request);
  if (!session) return signIn();
  if (limited(`review|${session.sub}|${clientIp(request)}`, 10, 10 * 60 * 1000)) return NextResponse.json({ message: "Too many tries. Wait a few minutes." }, { status: 429 });
  const result = saveReview(session.sub, (await request.json().catch(() => ({}))) as Record<string, unknown>);
  return "error" in result ? NextResponse.json({ message: result.error }, { status: 400 }) : NextResponse.json(result);
}

export async function DELETE(request: Request) {
  const session = owner(request);
  if (!session) return signIn();
  return removeOwnReview(session.sub, new URL(request.url).searchParams.get("id") ?? "") ? NextResponse.json({ ok: true }) : NextResponse.json({ message: "Not found." }, { status: 404 });
}
