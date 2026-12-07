"use client";

import { useState, type FormEvent } from "react";

import { usePersistedState } from "@/components/dashboard/context/usePersistedState";
import { MessageSquare, Star } from "lucide-react";

import { BackLink } from "@/components/dashboard/shared/BackLink";

type FeedbackEntry = {
  id: string;
  customerName: string;
  rating: number;
  comment: string;
  date: string;
};


export default function FeedbackPage() {
  const [feedback, setFeedback] = usePersistedState<FeedbackEntry[]>("customerFeedback", []);
  const [name, setName] = useState("");
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");

  const avgRating =
    feedback.reduce((sum, f) => sum + f.rating, 0) / (feedback.length || 1);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || !comment.trim()) return;

    setFeedback((current) => [
      {
        id: `f-${Date.now()}`,
        customerName: name.trim(),
        rating,
        comment: comment.trim(),
        date: new Date().toLocaleDateString("en-GB", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        }),
      },
      ...current,
    ]);
    setName("");
    setComment("");
    setRating(5);
  }

  return (
    <section className="w-full">
      <BackLink />
      <h2 className="mb-1 flex items-center gap-2 text-3xl font-bold tracking-tight md:text-4xl">
        <MessageSquare className="text-ink" size={30} />
        Feedback
      </h2>
      <p className="mb-6 max-w-2xl text-sm text-muted md:text-base">
        {feedback.length} review{feedback.length === 1 ? "" : "s"} · Average
        rating {avgRating.toFixed(1)} / 5
      </p>

      <div className="grid gap-5 lg:grid-cols-[1fr_2fr]">
        <article className="rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
          <h3 className="mb-4 text-base font-bold">Log Feedback</h3>
          <form onSubmit={handleSubmit} className="space-y-4">
            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-ink-2">
                Customer Name
              </span>
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
              />
            </label>
            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-ink-2">
                Rating
              </span>
              <div className="flex gap-1">
                {[1, 2, 3, 4, 5].map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setRating(value)}
                    aria-label={`${value} star`}
                  >
                    <Star
                      size={22}
                      className={
                        value <= rating
                          ? "fill-amber-400 text-amber-400"
                          : "text-line"
                      }
                    />
                  </button>
                ))}
              </div>
            </label>
            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-ink-2">
                Comment
              </span>
              <textarea
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                rows={3}
                className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none focus:border-focus"
              />
            </label>
            <button
              type="submit"
              className="w-full rounded-xl bg-primary px-5 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover"
            >
              Add Feedback
            </button>
          </form>
        </article>

        <div className="space-y-3">
          {feedback.map((entry) => (
            <article
              key={entry.id}
              className="rounded-2xl border border-line bg-surface p-4 shadow-[0_8px_24px_rgba(26,26,26,0.06)]"
            >
              <div className="flex items-center justify-between">
                <p className="font-bold text-ink">
                  {entry.customerName}
                </p>
                <span className="text-xs text-faint">{entry.date}</span>
              </div>
              <div className="mt-1 flex gap-0.5">
                {[1, 2, 3, 4, 5].map((value) => (
                  <Star
                    key={value}
                    size={14}
                    className={
                      value <= entry.rating
                        ? "fill-amber-400 text-amber-400"
                        : "text-line"
                    }
                  />
                ))}
              </div>
              <p className="mt-2 text-sm text-ink-2">{entry.comment}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
