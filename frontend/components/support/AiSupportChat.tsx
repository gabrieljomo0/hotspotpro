"use client";

// Business dashboard → the help button in the bottom-right corner → AI support. A chat window in the middle of the screen where anyone
// signed in can ask how something in HotspotPro works. Answers come from /api/ai-support; the
// assistant sees only what is typed here, never the business's data.

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Bot, LifeBuoy, Lightbulb, MessageCircleQuestion, Send, Sparkles, X } from "lucide-react";
import { SuggestionBox } from "./SuggestionBox";

import { InfoTip } from "@/components/dashboard/shared/InfoTip";

type Turn = { role: "user" | "assistant"; content: string };

const STORE = "hotspotpro:ai-support";
const SUGGESTIONS = [
  "How is revenue worked out?",
  "How do I give vouchers to an agent?",
  "What is agent commission?",
  "How do I add a new router?",
];

function loadTurns(): Turn[] {
  try {
    const raw = JSON.parse(sessionStorage.getItem(STORE) ?? "[]");
    return Array.isArray(raw) ? raw.filter((t) => t && (t.role === "user" || t.role === "assistant") && typeof t.content === "string") : [];
  } catch {
    return [];
  }
}

/**
 * The round help button in the bottom-right corner of every business dashboard page. Tap it for
 * "Ask AI support" (the chat window) or "Contact support" (Help & Support). It moves up while the
 * install-app bar is showing so the bar never covers it.
 */
/** agentId: on an agent's dashboard — their own support tickets and Suggest a feature (no AI support, which is for owners). */
export function FloatingHelp({ agentId }: { agentId?: string } = {}) {
  const [menu, setMenu] = useState(false);
  const [chat, setChat] = useState(false);
  const [suggest, setSuggest] = useState(false);
  const [lift, setLift] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const measure = () => {
      const bar = document.querySelector<HTMLElement>('[data-testid="install-app-bar"]');
      setLift(bar ? bar.getBoundingClientRect().height : 0);
    };
    measure();
    const watch = new MutationObserver(measure);
    watch.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", measure);
    return () => {
      watch.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) => boxRef.current && !boxRef.current.contains(e.target as Node) && setMenu(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [menu]);

  const item = "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-soft";
  return (
    <>
      <div ref={boxRef} className="fixed right-5 z-[60] flex flex-col items-end gap-3 print:hidden" style={{ bottom: 20 + lift }} data-testid="floating-help">
        {menu && (
          <div role="menu" className="w-64 rounded-2xl border border-line-strong bg-surface p-2 shadow-2xl" data-testid="floating-help-menu">
            {!agentId && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenu(false);
                setChat(true);
              }}
              className={item}
              data-testid="ai-support-open"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-soft text-primary">
                <Sparkles size={17} />
              </span>
              <span>
                <span className="block text-sm font-bold text-ink">Ask AI support</span>
                <span className="block text-xs text-muted">How anything works, right now</span>
              </span>
            </button>
            )}
            <Link href={agentId ? `/agent-portal/${agentId}/support` : "/dashboards/support"} role="menuitem" onClick={() => setMenu(false)} className={item} data-testid="contact-support">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-soft text-primary">
                <LifeBuoy size={17} />
              </span>
              <span>
                <span className="block text-sm font-bold text-ink">{agentId ? "Support tickets" : "Contact support"}</span>
                <span className="block text-xs text-muted">{agentId ? "Ask your admin for help" : "Tickets, WhatsApp, call or email"}</span>
              </span>
            </Link>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenu(false);
                setSuggest(true);
              }}
              className={item}
              data-testid="suggest-feature"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-soft text-primary">
                <Lightbulb size={17} />
              </span>
              <span>
                <span className="block text-sm font-bold text-ink">Suggest a feature</span>
                <span className="block text-xs text-muted">Type it, or send a voice note or video</span>
              </span>
            </button>
          </div>
        )}
        <div className="group relative flex items-center">
        {!menu && (
          <span className="pointer-events-none absolute right-16 hidden whitespace-nowrap rounded-full bg-ink px-3 py-1.5 text-xs font-semibold text-surface shadow-lg group-hover:block">
            Help, support &amp; suggestions
          </span>
        )}
        <button
          type="button"
          onClick={() => setMenu((v) => !v)}
          aria-label={menu ? "Close help" : "Help and support"}
          aria-expanded={menu}
          title="Help and support"
          className="flex h-14 w-14 items-center justify-center rounded-full bg-primary text-on-primary shadow-xl transition hover:scale-105 hover:bg-primary-hover"
          data-testid="floating-help-button"
        >
          {menu ? <X size={22} /> : <MessageCircleQuestion size={24} />}
        </button>
        </div>
      </div>
      {chat && <AiSupportChat onClose={() => setChat(false)} />}
      {suggest && <SuggestionBox onClose={() => setSuggest(false)} />}
    </>
  );
}

export function AiSupportChat({ onClose }: { onClose: () => void }) {
  const [turns, setTurns] = useState<Turn[]>(loadTurns);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [error, setError] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/ai-support", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("failed"))))
      .then((body) => !cancelled && setConfigured(body.configured === true))
      .catch(() => !cancelled && setConfigured(false));
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeRef.current();
    window.addEventListener("keydown", onKey);
    return () => {
      cancelled = true;
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  useEffect(() => {
    sessionStorage.setItem(STORE, JSON.stringify(turns.slice(-30)));
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [turns, busy]);

  async function ask(question: string) {
    const q = question.trim();
    if (!q || busy) return;
    const next: Turn[] = [...turns, { role: "user", content: q.slice(0, 2000) }];
    setTurns(next);
    setText("");
    setError("");
    setBusy(true);
    try {
      const r = await fetch("/api/ai-support", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: next.slice(-20) }),
      });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) {
        setError(body.message || "AI support couldn't answer just now. Please try again.");
        return;
      }
      if (body.configured === false) setConfigured(false);
      setTurns([...next, { role: "assistant", content: String(body.reply ?? "") }]);
    } catch {
      setError("Couldn't reach AI support. Check your connection and try again.");
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/50 p-0 sm:items-center sm:p-4" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="AI support"
        className="flex h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-line-strong bg-surface shadow-2xl sm:h-[600px] sm:rounded-2xl"
        data-testid="ai-support-chat"
      >
        <header className="flex items-center gap-3 border-b border-line px-5 py-3.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-on-primary">
            <Sparkles size={17} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1 font-bold text-ink">
              AI support
              <InfoTip label="About AI support">
                Ask how any page, figure or setting in HotspotPro works. The assistant only sees what you type here, not your vouchers, money or routers, and it can&apos;t change anything. Answers can be wrong now and then; for anything on your account, use Contact support. Never type passwords or PINs here.
              </InfoTip>
            </p>
            <p className="text-xs text-muted">Explains how anything in your dashboard works</p>
          </div>
          {turns.length > 0 && (
            <button type="button" onClick={() => { setTurns([]); setError(""); }} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-muted hover:bg-soft" data-testid="ai-support-clear">
              New chat
            </button>
          )}
          <button type="button" onClick={onClose} aria-label="Close AI support" className="rounded-lg p-1.5 text-muted hover:bg-soft">
            <X size={18} />
          </button>
        </header>

        <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-5 py-4" data-testid="ai-support-messages">
          {configured === false && (
            <div className="rounded-xl bg-soft px-4 py-3 text-sm text-ink" data-testid="ai-support-off">
              AI support isn&apos;t switched on yet. The HotspotPro team can still help you:{" "}
              <Link href="/dashboards/support" onClick={onClose} className="font-semibold text-primary underline">
                Contact support
              </Link>
              .
            </div>
          )}

          {turns.length === 0 && configured !== false && (
            <div className="py-6 text-center">
              <Bot size={30} className="mx-auto text-primary" />
              <p className="mt-2 font-bold text-ink">What would you like to know?</p>
              <p className="mt-1 text-sm text-muted">Ask in your own words, or pick one to start.</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {SUGGESTIONS.map((s) => (
                  <button key={s} type="button" onClick={() => ask(s)} className="rounded-full border border-line px-3.5 py-1.5 text-sm text-ink hover:bg-soft" data-testid="ai-support-suggestion">
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {turns.map((t, i) => (
            <div key={i} className={`flex ${t.role === "user" ? "justify-end" : "justify-start"}`}>
              <p
                className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm leading-6 ${
                  t.role === "user" ? "rounded-br-md bg-primary text-on-primary" : "rounded-bl-md bg-soft text-ink"
                }`}
                data-testid={t.role === "user" ? "ai-support-question" : "ai-support-answer"}
              >
                {t.content}
              </p>
            </div>
          ))}

          {busy && (
            <div className="flex justify-start">
              <p className="rounded-2xl rounded-bl-md bg-soft px-4 py-2.5 text-sm text-muted">Thinking…</p>
            </div>
          )}
          {error && <p className="rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-700">{error}</p>}
        </div>

        <form
          className="flex items-end gap-2 border-t border-line px-4 py-3"
          onSubmit={(e) => {
            e.preventDefault();
            void ask(text);
          }}
        >
          <textarea
            ref={inputRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void ask(text);
              }
            }}
            rows={1}
            maxLength={2000}
            placeholder={configured === false ? "AI support isn't switched on yet" : "Ask how something works…"}
            disabled={configured === false}
            className="max-h-32 min-h-[44px] flex-1 resize-none rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink outline-none focus:border-primary disabled:opacity-60"
            data-testid="ai-support-input"
          />
          <button
            type="submit"
            disabled={busy || !text.trim() || configured === false}
            aria-label="Send"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-on-primary hover:bg-primary-hover disabled:opacity-50"
            data-testid="ai-support-send"
          >
            <Send size={17} />
          </button>
        </form>
      </div>
    </div>
  );
}
