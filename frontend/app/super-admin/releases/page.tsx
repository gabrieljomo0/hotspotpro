"use client";

// Super admin → Releases. What is live for every business, what is waiting on the test copy,
// a button to push the tested version to everyone, and one to revert the last push.

import { useState } from "react";
import { CheckCircle2, CloudUpload, ExternalLink, Loader2, RotateCcw, XCircle } from "lucide-react";

import { Badge, Card, Loading, Table, Td, ago, api, dangerButton, inputClass, primaryButton, useApi, when } from "../ui";

type Commit = { sha: string; message: string; date: string; author: string };
type Release = { id: string; at: string; by: string; kind: "push" | "revert"; from: string; to: string; changes: string[]; revertedAt?: string };
type Deploy = { status: string; conclusion: string | null; url: string; sha: string; at: string; name: string };
type Data = {
  enabled: boolean; configured: boolean;
  branches?: { live: string; test: string };
  live?: Commit; test?: Commit;
  waiting?: Commit[]; canPush?: boolean; blocked?: string | null; canRevert?: boolean; lastPush?: Release | null;
  deploys?: Deploy[];
  history: Release[];
};

const short = (sha: string) => sha.slice(0, 7);

function DeployBadge({ d }: { d: Deploy }) {
  if (d.status !== "completed") return <Badge tone="blue"><span className="inline-flex items-center gap-1"><Loader2 size={12} className="animate-spin" /> Deploying</span></Badge>;
  if (d.conclusion === "success") return <Badge tone="green"><span className="inline-flex items-center gap-1"><CheckCircle2 size={12} /> Deployed</span></Badge>;
  return <Badge tone="red"><span className="inline-flex items-center gap-1"><XCircle size={12} /> {d.conclusion ?? "Failed"}</span></Badge>;
}

function Confirm({ word, label, busy, danger, onGo }: { word: string; label: string; busy: boolean; danger?: boolean; onGo: (typed: string) => void }) {
  const [typed, setTyped] = useState("");
  return (
    <div className="mt-4 flex flex-wrap items-center gap-2">
      <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={`Type ${word} to confirm`} className={`${inputClass} max-w-[220px]`} data-testid={`confirm-${word.toLowerCase()}`} />
      <button type="button" disabled={busy || typed.trim().toUpperCase() !== word} onClick={() => onGo(typed)} className={danger ? dangerButton : primaryButton}>
        {label}
      </button>
    </div>
  );
}

export default function ReleasesPage() {
  const { data, error, reload } = useApi<Data>("/api/super/releases", 20000);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  if (!data) return <Loading error={error} />;

  async function act(action: "push" | "revert", confirm: string) {
    setBusy(true);
    setNote(null);
    try {
      await api("/api/super/releases", { method: "POST", body: JSON.stringify({ action, confirm }) });
      setNote({ ok: true, text: action === "push"
        ? "Pushed. The website updates in about 2 minutes; the server redeploys if it changed (about 4 minutes)."
        : "Reverted. Businesses go back to the previous version in a few minutes." });
      await reload();
    } catch (e) {
      setNote({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1 className="mb-1 text-3xl font-bold tracking-tight">Releases</h1>
      <p className="mb-6 max-w-2xl text-sm text-[#737373]">
        New features go to the test copy first. When you have tried them there, push them to every business here. If something goes wrong, revert the last push.
      </p>

      {!data.enabled ? (
        <Card title="Not on this server">
          <p className="text-sm text-[#525252]">Releases are controlled from the live super admin, not from the test copy.</p>
        </Card>
      ) : !data.configured ? (
        <Card title="Almost ready">
          <p className="text-sm text-[#525252]">
            This server needs a GitHub token (HOTSPOTPRO_GITHUB_TOKEN on Fly) before it can push or revert. See TEST-COPY.txt in the project.
          </p>
        </Card>
      ) : (
        <>
          {note && (
            <p className={`mb-4 rounded-xl px-4 py-3 text-sm font-semibold ${note.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>{note.text}</p>
          )}

          <div className="mb-6 grid gap-4 md:grid-cols-2">
            <Card title="Live for all businesses" subtitle={`Branch ${data.branches?.live}`}>
              <p className="font-semibold text-[#1a1a1a]">{data.live?.message}</p>
              <p className="mt-1 text-xs text-[#737373]">{short(data.live?.sha ?? "")} · {ago(data.live?.date)}</p>
            </Card>
            <Card title="On the test copy" subtitle={`Branch ${data.branches?.test}`}>
              <p className="font-semibold text-[#1a1a1a]">{data.test?.message}</p>
              <p className="mt-1 text-xs text-[#737373]">{short(data.test?.sha ?? "")} · {ago(data.test?.date)}</p>
            </Card>
          </div>

          {(data.deploys?.length ?? 0) > 0 && (
            <div className="mb-6 flex flex-wrap gap-3">
              {data.deploys!.map((d) => (
                <a key={d.name} href={d.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-[#e6e6e6] bg-white px-3 py-2 text-sm">
                  <span className="font-semibold">{d.name}</span> <DeployBadge d={d} /> <span className="text-xs text-[#a3a3a3]">{short(d.sha)} · {ago(d.at)}</span> <ExternalLink size={13} className="text-[#a3a3a3]" />
                </a>
              ))}
            </div>
          )}

          <div className="mb-6 grid gap-4 lg:grid-cols-2">
            <Card title="Push to all businesses" subtitle="Makes the tested version live for everyone.">
              {data.blocked ? (
                <p className="text-sm text-red-700">{data.blocked}</p>
              ) : !data.canPush ? (
                <p className="text-sm text-[#737373]">Nothing new: the test copy and the live version are the same.</p>
              ) : (
                <>
                  <p className="mb-2 text-sm font-semibold text-[#1a1a1a]">{data.waiting!.length} change{data.waiting!.length === 1 ? "" : "s"} waiting:</p>
                  <ul className="max-h-56 space-y-1 overflow-y-auto text-sm text-[#525252]">
                    {data.waiting!.map((c) => (
                      <li key={c.sha}>• {c.message} <span className="text-xs text-[#a3a3a3]">({short(c.sha)}, {ago(c.date)})</span></li>
                    ))}
                  </ul>
                  <Confirm word="PUSH" busy={busy} onGo={(t) => act("push", t)} label={busy ? "Pushing…" : "Push to all businesses"} />
                </>
              )}
            </Card>

            <Card title="Revert last push" subtitle="Puts every business back on the version before the last push.">
              {data.canRevert && data.lastPush ? (
                <>
                  <p className="text-sm text-[#525252]">
                    Last push {when(data.lastPush.at)} by {data.lastPush.by}: back to <span className="font-mono">{short(data.lastPush.from)}</span>, removing {data.lastPush.changes.length} change{data.lastPush.changes.length === 1 ? "" : "s"}.
                  </p>
                  <p className="mt-2 text-xs text-[#737373]">Data businesses saved since the push is kept. The changes stay on the test copy so they can be fixed and pushed again.</p>
                  <Confirm word="REVERT" danger busy={busy} onGo={(t) => act("revert", t)} label={busy ? "Reverting…" : "Revert last push"} />
                </>
              ) : (
                <p className="text-sm text-[#737373]">{data.lastPush ? "The live version changed outside this page since the last push, so it cannot be reverted from here." : "No push to revert yet."}</p>
              )}
            </Card>
          </div>
        </>
      )}

      <Card title="History">
        <Table head={["When", "What", "Version", "By"]} empty={data.history.length ? undefined : "No pushes yet."}>
          {data.history.map((r) => (
            <tr key={r.id}>
              <Td className="whitespace-nowrap">{when(r.at)}</Td>
              <Td>
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  {r.kind === "push" ? <CloudUpload size={14} /> : <RotateCcw size={14} />}
                  {r.kind === "push" ? `Pushed ${r.changes.length} change${r.changes.length === 1 ? "" : "s"}` : "Reverted last push"}
                </span>
                {r.revertedAt && <span className="ml-2"><Badge tone="amber">reverted</Badge></span>}
                {r.changes.length > 0 && <p className="mt-1 text-xs text-[#737373]">{r.changes.slice(0, 3).join(" · ")}{r.changes.length > 3 ? ` +${r.changes.length - 3}` : ""}</p>}
              </Td>
              <Td className="whitespace-nowrap font-mono text-xs">{short(r.from)} → {short(r.to)}</Td>
              <Td>{r.by}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
