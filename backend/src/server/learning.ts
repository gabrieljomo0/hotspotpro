// The Learn area: learner accounts, course places (enrolments), lesson progress and paying for
// courses on Paystack. Learners are kept apart from business accounts: they sign in with their own
// cookie and only ever see the learning dashboard (/learn/dashboard).

import crypto from "node:crypto";
import { hashPassword, verifyPassword } from "./auth";
import { billingCurrency, paystackEnabled, paystackKey } from "./billing";
import { allCourses } from "./courses";
import {
  addAudit, platformSettings, setPlatformSettings,
  type CourseRecord, type EnrolmentRecord, type LearnerRecord, type LessonRecord,
} from "./store";

const API = (process.env.PAYSTACK_API_URL || "https://api.paystack.co").replace(/\/+$/, "");
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

// ---- learners -----------------------------------------------------------------

export function allLearners(): LearnerRecord[] {
  return platformSettings().learners ?? [];
}
export function findLearner(id: string | null) {
  return id ? allLearners().find((l) => l.id === id) ?? null : null;
}
function saveLearner(next: LearnerRecord) {
  const list = allLearners();
  setPlatformSettings({ learners: list.some((l) => l.id === next.id) ? list.map((l) => (l.id === next.id ? next : l)) : [...list, next] });
}

/** Public fields only (never the password hash). */
export function learnerView(l: LearnerRecord) {
  return { id: l.id, name: l.name, email: l.email, phone: l.phone ?? "", language: l.language ?? "" };
}

export function registerLearner(input: { name?: unknown; email?: unknown; phone?: unknown; password?: unknown; language?: unknown }) {
  const name = text(input.name, 80);
  const email = text(input.email, 120).toLowerCase();
  const phone = text(input.phone, 30);
  const password = typeof input.password === "string" ? input.password : "";
  if (!name) return { error: "Enter your name." };
  if (!EMAIL.test(email)) return { error: "Enter a valid email address." };
  if (password.length < 8) return { error: "Choose a password of at least 8 characters." };
  if (allLearners().some((l) => l.email === email)) return { error: "There is already a learning account with this email. Sign in instead." };
  const learner: LearnerRecord = {
    id: `lr_${crypto.randomBytes(6).toString("hex")}`,
    name, email, phone: phone || undefined,
    language: text(input.language, 20) === "Twi" ? "Twi" : "English",
    passwordHash: hashPassword(password),
    createdAt: new Date().toISOString(),
  };
  saveLearner(learner);
  addAudit({ type: "learner", text: `New learner signed up: ${name}`, actor: email });
  return { learner };
}

export function signInLearner(emailIn: unknown, password: unknown) {
  const email = text(emailIn, 120).toLowerCase();
  const learner = allLearners().find((l) => l.email === email);
  if (!learner || typeof password !== "string" || !verifyPassword(password, learner.passwordHash)) {
    return { error: "Wrong email or password." };
  }
  if (learner.suspended) return { error: "This learning account has been switched off. Contact support." };
  saveLearner({ ...learner, lastSeenAt: new Date().toISOString() });
  return { learner };
}

export function setLearnerSuspended(id: string, suspended: boolean) {
  const learner = findLearner(id);
  if (!learner) return null;
  const next = { ...learner, suspended };
  saveLearner(next);
  return next;
}

// ---- enrolments -----------------------------------------------------------------

export function allEnrolments(): EnrolmentRecord[] {
  return platformSettings().enrolments ?? [];
}
function saveEnrolment(next: EnrolmentRecord) {
  const list = allEnrolments();
  setPlatformSettings({ enrolments: list.some((e) => e.id === next.id) ? list.map((e) => (e.id === next.id ? next : e)) : [...list, next] });
  return next;
}
function enrolmentOf(learnerId: string, courseId: string) {
  return allEnrolments().find((e) => e.learnerId === learnerId && e.courseId === courseId) ?? null;
}
function course(id: string): CourseRecord | null {
  return allCourses().find((c) => c.id === id) ?? null;
}

/** Give a learner access to a course (free course, a confirmed payment, or the super admin). */
export function activate(learnerId: string, courseId: string, via: "free" | "paystack" | "admin", extra: { amount?: number; reference?: string } = {}) {
  const now = new Date().toISOString();
  const found = enrolmentOf(learnerId, courseId);
  if (found?.status === "active") return found;
  return saveEnrolment({
    id: found?.id ?? `en_${crypto.randomBytes(6).toString("hex")}`,
    learnerId, courseId, status: "active", createdAt: found?.createdAt ?? now, activatedAt: now, via,
    amount: extra.amount, reference: extra.reference, done: found?.done ?? [],
  });
}

export function removeEnrolment(learnerId: string, courseId: string) {
  const found = enrolmentOf(learnerId, courseId);
  if (!found) return false;
  setPlatformSettings({ enrolments: allEnrolments().filter((e) => e.id !== found.id) });
  return true;
}

export function markLesson(learnerId: string, courseId: string, lessonId: string, done: boolean) {
  const found = enrolmentOf(learnerId, courseId);
  if (!found || found.status !== "active") return { error: "Enroll in this course first." };
  if (!course(courseId)?.lessons?.some((l) => l.id === lessonId)) return { error: "That lesson no longer exists." };
  const set = new Set(found.done ?? []);
  if (done) set.add(lessonId); else set.delete(lessonId);
  return { enrolment: saveEnrolment({ ...found, done: [...set] }) };
}

/** Everything the learning dashboard needs for one learner. Lessons only for courses they can open. */
export function dashboardFor(learner: LearnerRecord) {
  const mine = allEnrolments().filter((e) => e.learnerId === learner.id);
  const courses = allCourses()
    .filter((c) => c.published || mine.some((e) => e.courseId === c.id && e.status === "active"))
    .map((c) => {
      const enrolment = mine.find((e) => e.courseId === c.id) ?? null;
      const open = enrolment?.status === "active";
      const lessons = c.lessons ?? [];
      return {
        id: c.id, title: c.title, summary: c.summary, level: c.level, format: c.format, duration: c.duration,
        price: c.price, startsAt: c.startsAt, imageUrl: c.imageUrl,
        lessonCount: lessons.length,
        status: enrolment ? enrolment.status : null,
        done: open ? (enrolment?.done ?? []).filter((id) => lessons.some((l) => l.id === id)) : [],
        // Before paying: free preview lessons in full, the others by title only (locked).
        lessons: open ? lessons : lessons.map((l) => (l.preview ? l : { id: l.id, title: l.title, locked: true })),
        language: c.language ?? "English",
        previewUrl: c.previewUrl,
        /** The extra link (WhatsApp group, live class…) and other hosts, only for learners on the course. */
        link: open && c.enrollUrl ? { url: c.enrollUrl, label: c.enrollLabel || "Open link" } : null,
        platforms: open ? c.platforms ?? [] : (c.platforms ?? []).map((p) => ({ name: p.name })),
      };
    });
  return { learner: learnerView(learner), courses, payOnline: paystackEnabled(), currency: billingCurrency() };
}

// ---- paying for a course on Paystack -----------------------------------------------

async function paystack(path: string, init: { method?: string; body?: unknown } = {}) {
  const response = await fetch(`${API}${path}`, {
    method: init.method ?? "GET",
    headers: { Authorization: `Bearer ${paystackKey()}`, "Content-Type": "application/json" },
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(20000),
  });
  const json = (await response.json().catch(() => ({}))) as { status?: boolean; message?: string; data?: Record<string, unknown> };
  return { ok: response.ok && json.status === true, message: json.message ?? `Paystack answered ${response.status}`, data: json.data ?? {} };
}

/** Enroll: a free course opens at once; a paid one returns Paystack's checkout link. */
export async function enroll(learner: LearnerRecord, courseId: string, callbackUrl: string) {
  const c = course(courseId);
  if (!c || !c.published) return { error: "This course is not open for enrolment." };
  const found = enrolmentOf(learner.id, courseId);
  if (found?.status === "active") return { active: true as const };
  if (!(c.price > 0)) {
    activate(learner.id, courseId, "free");
    addAudit({ type: "learner", text: `${learner.name} enrolled in "${c.title}" (free)`, actor: learner.email });
    return { active: true as const };
  }
  if (!paystackEnabled()) return { error: "Online payment is not set up yet. Contact support to join this course." };
  const reference = `HSC-${Date.now().toString(36)}-${crypto.randomBytes(4).toString("hex")}`.toUpperCase();
  const result = await paystack("/transaction/initialize", {
    method: "POST",
    body: {
      email: learner.email,
      amount: Math.round(c.price * 100),
      currency: billingCurrency(),
      reference,
      callback_url: callbackUrl,
      metadata: { kind: "hotspotpro-course", learnerId: learner.id, courseId, price: c.price },
    },
  });
  if (!result.ok || typeof result.data.authorization_url !== "string") return { error: result.message || "Could not start the payment." };
  saveEnrolment({
    id: found?.id ?? `en_${crypto.randomBytes(6).toString("hex")}`,
    learnerId: learner.id, courseId, status: "pending", createdAt: found?.createdAt ?? new Date().toISOString(), reference, done: found?.done ?? [],
  });
  return { url: result.data.authorization_url as string, reference };
}

type Tx = { status?: string; reference?: string; amount?: number; currency?: string; metadata?: unknown };
function courseMeta(tx: Tx) {
  const raw = typeof tx.metadata === "string" ? (() => { try { return JSON.parse(tx.metadata as string); } catch { return {}; } })() : tx.metadata ?? {};
  return raw as { kind?: string; learnerId?: string; courseId?: string };
}
export function isCoursePayment(tx: Tx) {
  return courseMeta(tx).kind === "hotspotpro-course";
}

/** A successful Paystack payment for a course: open it for the learner. Safe to call more than once. */
export function applyCoursePayment(tx: Tx) {
  const meta = courseMeta(tx);
  if (meta.kind !== "hotspotpro-course" || !meta.learnerId || !meta.courseId) return { applied: false, message: "Not a course payment." };
  if (tx.status !== "success") return { applied: false, message: "The payment did not go through." };
  const c = course(meta.courseId);
  const learner = findLearner(meta.learnerId);
  if (!c || !learner) return { applied: false, message: "The course or learner no longer exists." };
  // The amount was fixed by this server when checkout started, so a later price change is honoured as agreed.
  const paid = (tx.amount ?? 0) / 100;
  const before = enrolmentOf(learner.id, c.id);
  if (before?.status === "active") return { applied: false, message: "Already open." };
  activate(learner.id, c.id, "paystack", { amount: paid, reference: tx.reference });
  addAudit({ type: "learner", text: `${learner.name} paid ${tx.currency ?? ""} ${paid} for "${c.title}"`, actor: learner.email });
  return { applied: true, message: "Payment received. The course is open." };
}

export async function verifyCoursePayment(learnerId: string, reference: string) {
  if (!paystackEnabled()) return { error: "Online payment is not set up." };
  if (!/^[A-Za-z0-9_-]{6,100}$/.test(reference)) return { error: "Unknown payment." };
  const result = await paystack(`/transaction/verify/${encodeURIComponent(reference)}`);
  if (!result.ok) return { error: result.message };
  const tx = result.data as Tx;
  if (courseMeta(tx).learnerId !== learnerId) return { error: "This payment belongs to someone else." };
  if (tx.status !== "success") return { error: tx.status === "abandoned" ? "The payment was not finished." : "The payment did not go through." };
  return { ok: true, ...applyCoursePayment(tx) };
}

// ---- lessons (super admin) ---------------------------------------------------------

/** Check and tidy a course's lessons as sent by the super admin's editor. */
export function cleanLessons(input: unknown): { error: string } | LessonRecord[] {
  if (!Array.isArray(input)) return { error: "Lessons must be a list." };
  if (input.length > 200) return { error: "A course can have up to 200 lessons." };
  const out: LessonRecord[] = [];
  for (const [i, raw] of input.entries()) {
    const row = (raw ?? {}) as Record<string, unknown>;
    const title = text(row.title, 150);
    if (!title) return { error: `Lesson ${i + 1} needs a title.` };
    let videoUrl = text(row.videoUrl, 500) || undefined;
    if (videoUrl) {
      try {
        const u = new URL(/^[a-z]+:\/\//i.test(videoUrl) ? videoUrl : `https://${videoUrl}`);
        if (u.protocol !== "https:" && u.protocol !== "http:") return { error: `Lesson ${i + 1}: the video must be a web address.` };
        videoUrl = u.toString();
      } catch {
        return { error: `Lesson ${i + 1}: the video must be a web address.` };
      }
    }
    const id = typeof row.id === "string" && /^ls_[a-f0-9]{8,}$/.test(row.id) ? row.id : `ls_${crypto.randomBytes(5).toString("hex")}`;
    out.push({ id, title, videoUrl, notes: text(row.notes, 20000) || undefined, preview: row.preview === true || undefined });
  }
  return out;
}
