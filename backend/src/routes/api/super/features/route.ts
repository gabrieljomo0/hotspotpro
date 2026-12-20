import { NextResponse } from "next/server";
import { isDenied, requireSuper } from "@/server/superGuard";
import { FEATURE_KEYS, featureStates, setFeatureCheck, setFeatureReleased, type FeatureKey } from "@/server/features";
import { addAudit } from "@/server/store";

// Super admin → New features: which new features every business sees.
//   GET                       -> { features: { [key]: { released, at, by } } }
//   POST { key, released }    -> release a feature to every business, or take it back to super admin only
//   POST { key, check, done } -> tick or untick one of its test steps
export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  return NextResponse.json({ features: featureStates() });
}

export async function POST(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const { key, released, check, done } = (await request.json().catch(() => ({}))) as { key?: string; released?: unknown; check?: unknown; done?: unknown };
  if (!key || !(FEATURE_KEYS as readonly string[]).includes(key)) return NextResponse.json({ message: "Unknown feature." }, { status: 400 });
  if (typeof check === "string" && /^[a-z0-9-]{1,40}$/.test(check) && typeof done === "boolean") {
    setFeatureCheck(key as FeatureKey, check, done);
    return NextResponse.json({ features: featureStates() });
  }
  if (typeof released !== "boolean") {
    return NextResponse.json({ message: "Unknown feature." }, { status: 400 });
  }
  setFeatureReleased(key as FeatureKey, released, guard.email);
  addAudit({ type: "feature", text: `${guard.email} ${released ? "released" : "took back"} "${key}" ${released ? "to every business" : "to super admin only"}`, actor: guard.email });
  return NextResponse.json({ features: featureStates() });
}
