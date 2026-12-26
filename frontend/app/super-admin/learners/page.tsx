"use client";

// Super admin → Learners. Everyone with a learning account (from /learn), the courses they are on,
// how they got in (free, paid on Paystack, or given by you) and how far they are. Give someone a
// course by hand (e.g. they paid cash), take a course away, or switch an account off.

import { confirmThen } from "@/components/dashboard/shared/askConfirm";
import { useMemo, useState } from "react";
import { Search } from "lucide-react";

import { Badge, Card, Loading, api, ago, dangerButton, inputClass, quietButton, useApi, PageInfo } from "../ui";
import { platformMoney, usePlatformCurrency } from "@/lib/platformMoney";

type LearnerCourse = { courseId: string; title: string; status: "pending" | "active"; via: string | null; amount: number | null; done: number; lessons: number };
type Learner = { id: string; name: string; email: string; phone: string; createdAt: string; lastSeenAt: string | null; suspended: boolean; courses: LearnerCourse[] };
type Course = { id: string; title: string };

const VIA: Record<string, string> = { free: "Free", paystack: "Paid online", admin: "Given by you" };

export default function LearnersPage() {
  usePlatformCurrency(); // re-render once the platform currency is known
  const { data, error, reload } = useApi<{ learners: Learner[] }>("/api/super/learners", 30000);
  const { data: courseData } = useApi<{ courses: Course[] }>("/api/super/courses", 60000);
  const [query, setQuery] = useState("");
  const [grant, setGrant] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function run(body: Record<string, unknown>, done: string) {
    setBusy(true);
    setMessage(null);
    try {
      await api("/api/super/learners", { method: "POST", body: JSON.stringify(body) });
      setMessage({ ok: true, text: done });
      await reload();
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  const learners = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = data?.learners ?? [];
    return q ? list.filter((l) => `${l.name} ${l.email} ${l.phone}`.toLowerCase().includes(q)) : list;
  }, [data, query]);
  const courses = courseData?.courses ?? [];

  return (
    <>
    <PageInfo>People with a learning account. They sign in on the Learn page (/learn) and never see a business dashboard.</PageInfo>
    <Card>
      <div className="relative mb-4 max-w-md">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <input className={`${inputClass} pl-9`} placeholder="Search name, email or phone" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {message && <p className={`mb-3 text-sm ${message.ok ? "text-ink" : "text-red-600"}`}>{message.text}</p>}
      {!data ? (
        <Loading error={error} />
      ) : learners.length === 0 ? (
        <p className="text-sm text-muted">{query ? "No learner matches that." : "No one has signed up to learn yet."}</p>
      ) : (
        <ul className="divide-y divide-line">
          {learners.map((l) => {
            const missing = courses.filter((c) => !l.courses.some((m) => m.courseId === c.id && m.status === "active"));
            return (
              <li key={l.id} className="py-4" data-testid="learner-row">
                <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
                  <div>
                    <p className="font-semibold text-ink">
                      {l.name} {l.suspended && <Badge tone="red">Switched off</Badge>}
                    </p>
                    <p className="text-sm text-ink-2">{l.email}{l.phone ? ` · ${l.phone}` : ""}</p>
                    <p className="text-xs text-muted">Joined {ago(l.createdAt)}{l.lastSeenAt ? ` · last signed in ${ago(l.lastSeenAt)}` : ""}</p>
                  </div>
                  <button
                    type="button"
                    className={quietButton}
                    disabled={busy}
                    onClick={() => run({ action: "suspend", learnerId: l.id, suspended: !l.suspended }, l.suspended ? "Switched on." : "Switched off.")}
                  >
                    {l.suspended ? "Switch on" : "Switch off"}
                  </button>
                </div>

                <div className="mt-3 space-y-2">
                  {l.courses.length === 0 && <p className="text-sm text-muted">Not on any course yet.</p>}
                  {l.courses.map((c) => (
                    <div key={c.courseId} className="flex flex-wrap items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm">
                      <span className="font-medium text-ink">{c.title}</span>
                      {c.status === "active" ? <Badge tone="green">{c.via ? VIA[c.via] ?? "On course" : "On course"}</Badge> : <Badge tone="amber">Waiting for payment</Badge>}
                      {c.amount ? <Badge tone="blue">{platformMoney(c.amount, 0)}</Badge> : null}
                      {c.status === "active" && c.lessons > 0 && <span className="text-xs text-muted">{c.done}/{c.lessons} lessons done</span>}
                      <span className="ml-auto flex gap-2">
                        {c.status === "pending" && (
                          <button type="button" className={quietButton} disabled={busy} onClick={() => run({ action: "grant", learnerId: l.id, courseId: c.courseId }, "Course opened for them.")}>
                            Mark paid
                          </button>
                        )}
                        <button
                          type="button"
                          className={dangerButton}
                          disabled={busy}
                          onClick={() => {
                            confirmThen(`Take "${c.title}" away from ${l.name}?`, "Take it away", () => void run({ action: "remove", learnerId: l.id, courseId: c.courseId }, "Removed from the course."));
                          }}
                        >
                          Remove
                        </button>
                      </span>
                    </div>
                  ))}
                </div>

                {missing.length > 0 && (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <select className={`${inputClass} max-w-xs`} value={grant[l.id] ?? ""} onChange={(e) => setGrant((g) => ({ ...g, [l.id]: e.target.value }))}>
                      <option value="">Give a course…</option>
                      {missing.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
                    </select>
                    <button
                      type="button"
                      className={quietButton}
                      disabled={busy || !grant[l.id]}
                      onClick={() => run({ action: "grant", learnerId: l.id, courseId: grant[l.id] }, "Course opened for them.")}
                    >
                      Give access
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
    </>
  );
}
