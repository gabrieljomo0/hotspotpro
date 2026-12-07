// Releases: the super admin pushes what is on the TEST copy (the staging branch) to every business
// (the master branch), or reverts the last push. Moving master is all this does: Vercel rebuilds the
// website from master, and the "Deploy live server" GitHub workflow redeploys the server on Fly.
//
// Settings (live server only):
//   HOTSPOTPRO_RELEASES=on            show the controls on this server
//   HOTSPOTPRO_GITHUB_TOKEN           fine-grained token: this repository, Contents read/write, Actions read
//   HOTSPOTPRO_GITHUB_REPO            owner/name (default gabrieljomo0/hotspotpro)
//   HOTSPOTPRO_LIVE_BRANCH / HOTSPOTPRO_TEST_BRANCH   (default master / staging)

export const LIVE_BRANCH = () => process.env.HOTSPOTPRO_LIVE_BRANCH || "master";
export const TEST_BRANCH = () => process.env.HOTSPOTPRO_TEST_BRANCH || "staging";
const REPO = () => process.env.HOTSPOTPRO_GITHUB_REPO || "gabrieljomo0/hotspotpro";

export function releasesEnabled() {
  return process.env.HOTSPOTPRO_RELEASES === "on";
}
export function releasesConfigured() {
  return releasesEnabled() && (process.env.HOTSPOTPRO_GITHUB_TOKEN || "").length > 20;
}

export class GitHubError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

async function gh<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`https://api.github.com/repos/${REPO()}${path}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${process.env.HOTSPOTPRO_GITHUB_TOKEN}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "hotspotpro-releases",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
    },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    const message = (() => { try { return (JSON.parse(text) as { message?: string }).message; } catch { return ""; } })();
    throw new GitHubError(`GitHub said ${response.status}${message ? `: ${message}` : ""}`, response.status);
  }
  return (await response.json()) as T;
}

export type Commit = { sha: string; message: string; date: string; author: string };
type GhCommit = { sha: string; commit: { message: string; author?: { name?: string; date?: string } } };
const toCommit = (c: GhCommit): Commit => ({
  sha: c.sha,
  message: c.commit.message.split("\n")[0],
  date: c.commit.author?.date ?? "",
  author: c.commit.author?.name ?? "",
});

export async function branchHead(branch: string): Promise<Commit> {
  const b = await gh<{ commit: GhCommit }>(`/branches/${encodeURIComponent(branch)}`);
  return toCommit(b.commit);
}

/** How `head` relates to `base`: the commits it has that base lacks, and whether base can simply move forward to it. */
export async function compare(base: string, head: string) {
  const c = await gh<{ status: "ahead" | "behind" | "identical" | "diverged"; ahead_by: number; behind_by: number; commits: GhCommit[] }>(
    `/compare/${encodeURIComponent(base)}...${encodeURIComponent(head)}`,
  );
  return { status: c.status, aheadBy: c.ahead_by, behindBy: c.behind_by, commits: c.commits.map(toCommit).reverse() };
}

/** Point a branch at a commit. force=false only allows moving forward. */
export async function moveBranch(branch: string, sha: string, force: boolean) {
  await gh(`/git/refs/heads/${encodeURIComponent(branch)}`, { method: "PATCH", body: JSON.stringify({ sha, force }) });
}

export type DeployRun = { status: string; conclusion: string | null; url: string; sha: string; at: string; name: string };
/** The latest run of each server-deploy workflow (so the page can show "deploying…" / "failed"). */
export async function latestDeploys(): Promise<DeployRun[]> {
  const runs = await gh<{ workflow_runs: { name: string; status: string; conclusion: string | null; html_url: string; head_sha: string; created_at: string; path: string }[] }>(
    `/actions/runs?per_page=20`,
  ).catch(() => ({ workflow_runs: [] }));
  const seen = new Set<string>();
  const out: DeployRun[] = [];
  for (const r of runs.workflow_runs) {
    if (!/deploy-(live|test)\.yml$/.test(r.path) || seen.has(r.path)) continue;
    seen.add(r.path);
    out.push({ name: r.name, status: r.status, conclusion: r.conclusion, url: r.html_url, sha: r.head_sha, at: r.created_at });
  }
  return out;
}
