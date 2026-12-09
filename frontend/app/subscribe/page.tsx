import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Wifi } from "lucide-react";

// The Subscribe page is being rewritten. Until its new content is ready it only says so.
export const metadata: Metadata = { title: "Subscribe" };

export default function SubscribePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-surface px-5 text-center text-ink">
      <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-primary text-on-primary"><Wifi className="h-7 w-7" /></span>
      <h1 className="mt-5 text-3xl font-black">Coming soon</h1>
      <p className="mt-2 max-w-md text-muted">This page is being updated. Please check back later.</p>
      <Link href="/" className="mt-6 inline-flex items-center gap-2 text-sm font-semibold hover:underline"><ArrowLeft size={16} /> Back to home</Link>
    </main>
  );
}
