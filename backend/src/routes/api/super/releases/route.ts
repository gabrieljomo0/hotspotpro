import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { isDenied, requireSuper } from "@/server/superGuard";
import { addAudit, platformSettings, setPlatformSettings, type ReleaseRecord } from "@/server/store";
import {
  GitHubError, LIVE_BRANCH, TEST_BRANCH, branchHead, compare, latestDeploys, moveBranch, releasesConfigured, releasesEnabled,
} from "@/server/releases";

// Super admin → Releases. GET: what is live, what is waiting on the test copy, past pushes.
// POST { action: "push" | "revert", confirm }: push the test copy to every business, or undo the last push.

const fail = (e: unknown) =>
  NextResponse.json({ message: e instanceof Error ? e.message : "GitHub could not be reached." }, { status: e instanceof GitHubError && e.status < 500 ? 400 : 502 });

/** The newest push that has not been reverted: what "Revert last push" undoes. */
function lastPush(history: ReleaseRecord[]) {
  for (let i = history.length - 1; i >= 0; i--) {
    const r = history[i];
    if (r.kind === "push") return r.revertedAt ? null : r;
  }
  return null;
}

export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const history = platformSettings().releases ?? [];
  if (!releasesEnabled()) return NextResponse.json({ enabled: false, configured: false, history: [] });
  if (!releasesConfigured()) return NextResponse.json({ enabled: true, configured: false, history: history.slice().reverse() });
  try {
    const [live, test] = await Promise.all([branchHead(LIVE_BRANCH()), branchHead(TEST_BRANCH())]);
    const diff = await compare(live.sha, test.sha);
    const deploys = await latestDeploys();
    const last = lastPush(history);
    return NextResponse.json({
      enabled: true,
      configured: true,
      branches: { live: LIVE_BRANCH(), test: TEST_BRANCH() },
      live,
      test,
      waiting: diff.status === "ahead" ? diff.commits : [],
      // "behind"/"diverged": live has changes the test copy lacks, so it cannot simply move forward.
      canPush: diff.status === "ahead",
      blocked: diff.status === "diverged" || diff.status === "behind" ? `The live version has changes that are not on the test copy (${diff.status}). Bring ${TEST_BRANCH()} up to date with ${LIVE_BRANCH()} first.` : null,
      canRevert: !!last && last.to === live.sha,
      lastPush: last,
      deploys,
      history: history.slice().reverse().slice(0, 50),
    });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  if (!releasesConfigured()) return NextResponse.json({ message: "Releases are not set up on this server." }, { status: 400 });
  const body = (await request.json().catch(() => ({}))) as { action?: string; confirm?: string };
  const action = body.action === "revert" ? "revert" : body.action === "push" ? "push" : null;
  if (!action) return NextResponse.json({ message: "Say push or revert." }, { status: 400 });
  if (String(body.confirm ?? "").trim().toUpperCase() !== action.toUpperCase()) {
    return NextResponse.json({ message: `Type ${action.toUpperCase()} to confirm.` }, { status: 400 });
  }
  const history = platformSettings().releases ?? [];
  try {
    const live = await branchHead(LIVE_BRANCH());
    if (action === "push") {
      const test = await branchHead(TEST_BRANCH());
      const diff = await compare(live.sha, test.sha);
      if (diff.status !== "ahead") return NextResponse.json({ message: diff.status === "identical" ? "Nothing new on the test copy." : "The live version has changes the test copy lacks; it cannot be pushed as is." }, { status: 409 });
      await moveBranch(LIVE_BRANCH(), test.sha, false);
      const record: ReleaseRecord = { id: crypto.randomUUID(), at: new Date().toISOString(), by: guard.email, kind: "push", from: live.sha, to: test.sha, changes: diff.commits.map((c) => c.message).slice(0, 50) };
      setPlatformSettings({ releases: [...history, record].slice(-200) });
      addAudit({ type: "release", text: `Pushed ${diff.commits.length} change${diff.commits.length === 1 ? "" : "s"} to all businesses (${live.sha.slice(0, 7)} → ${test.sha.slice(0, 7)})`, actor: guard.email });
      return NextResponse.json({ ok: true, release: record });
    }
    const last = lastPush(history);
    if (!last) return NextResponse.json({ message: "There is no push to revert." }, { status: 409 });
    if (last.to !== live.sha) return NextResponse.json({ message: "The live version changed outside this page since the last push, so it is not reverted automatically." }, { status: 409 });
    await moveBranch(LIVE_BRANCH(), last.from, true);
    const now = new Date().toISOString();
    const record: ReleaseRecord = { id: crypto.randomUUID(), at: now, by: guard.email, kind: "revert", from: live.sha, to: last.from, changes: last.changes };
    setPlatformSettings({ releases: [...history.map((r) => (r.id === last.id ? { ...r, revertedAt: now } : r)), record].slice(-200) });
    addAudit({ type: "release", text: `Reverted the last push (${live.sha.slice(0, 7)} → ${last.from.slice(0, 7)})`, actor: guard.email });
    return NextResponse.json({ ok: true, release: record });
  } catch (e) {
    return fail(e);
  }
}
