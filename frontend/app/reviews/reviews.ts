export type Review = { id: string; name: string; certified: boolean; stars: number; text: string; at: string };
export type RatedDevice = { device: string; category: string; photoUrl?: string; count: number; average: number; reviews: Review[] };
export type MyReview = { id: string; device: string; stars: number; text: string; status: "pending" | "approved" | "rejected"; at: string };
export type ReviewsData = { open: boolean; devices: RatedDevice[]; me: { name: string; reviews: MyReview[]; choices: string[] } | null };

export const countText = (n: number) => `${n} review${n === 1 ? "" : "s"}`;
/** Where somebody without an account goes first. */
export const WRITE_HREF = "/reviews#write";
export async function loadReviews(): Promise<ReviewsData | null> {
  const r = await fetch("/api/reviews", { cache: "no-store", credentials: "same-origin" }).catch(() => null);
  return r?.ok ? ((await r.json()) as ReviewsData) : null;
}
