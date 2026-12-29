"use client";

// Opened by scanning the QR code on a printed voucher. On the shop's Wi-Fi the phone goes straight on to the login page,
// which signs in with the voucher by itself. Anywhere else it first says which Wi-Fi to join.

import { use, useEffect, useState } from "react";
import { Loader2, Wifi } from "lucide-react";
import { keepScanned, readScanLink, type Scanned } from "@/lib/scan";

/** Opened over plain http, any Wi-Fi with a login page answers it with that page. For access points whose own address we do not know. */
const ANY_PAGE = "http://captive.apple.com/";

export default function ScannedVoucherPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [voucher, setVoucher] = useState<Scanned | null>(null);
  const [answer, setAnswer] = useState<{ wifi: string; here: boolean; login: string } | null>(null);
  const [problem, setProblem] = useState("");
  const [going, setGoing] = useState(false);

  function connect(v: Scanned, login: string) {
    keepScanned(v);
    setGoing(true);
    // Not on this Wi-Fi: nothing answers there, and the page stays.
    window.setTimeout(() => setGoing(false), 12_000);
    window.location.assign(login || ANY_PAGE);
  }

  useEffect(() => {
    let gone = false;
    const v = readScanLink(window.location.hash);
    const ask = async () => {
      if (!v) { setProblem("This QR code has no voucher in it. Type the code printed on the voucher instead."); return; }
      setVoucher(v);
      const r = await fetch("/api/public/scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, code: v.code }), signal: AbortSignal.timeout(15_000) }).catch(() => null);
      const body = await r?.json().catch(() => null);
      if (gone) return;
      if (!r || !body) { setProblem("Could not reach the service. Check that you are on the shop's Wi-Fi, then scan again."); return; }
      if (!r.ok) { setProblem(body.message ?? "This voucher was not found."); return; }
      setAnswer(body);
      if (body.here) connect(v, body.login);
    };
    void ask();
    return () => { gone = true; };
  }, [id]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-soft px-4">
      <div className="w-full max-w-sm rounded-2xl border border-line bg-surface p-8 text-center" data-testid="scan-page">
        <Wifi size={30} className="mx-auto text-ink" />
        {voucher && <p className="mt-4 font-mono text-2xl font-bold tracking-wider text-ink" data-testid="scan-code">{voucher.code}</p>}
        {problem ? (
          <p className="mt-3 text-base font-semibold text-ink" role="alert" data-testid="scan-problem">{problem}</p>
        ) : !answer || going ? (
          <p className="mt-3 inline-flex items-center gap-2 text-base text-muted" role="status"><Loader2 size={18} className="animate-spin" /> {answer ? "Connecting you…" : "Checking your voucher…"}</p>
        ) : (
          <>
            <p className="mt-3 text-base text-ink-2" data-testid="scan-join">First join the Wi-Fi{answer.wifi ? <> at <b>{answer.wifi}</b></> : ""}, then tap Connect.</p>
            <button type="button" data-testid="scan-connect" onClick={() => voucher && connect(voucher, answer.login)} className="mt-5 h-12 w-full rounded-full bg-primary text-base font-bold text-on-primary hover:bg-primary-hover">Connect</button>
          </>
        )}
      </div>
    </main>
  );
}
