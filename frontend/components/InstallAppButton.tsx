"use client";

import { Download, Share, Wifi, X } from "lucide-react";
import { useEffect, useState } from "react";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const DISMISS_KEY = "hotspotpro:pwa-button-dismissed";

function isStandalone() {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    ("standalone" in navigator && (navigator as Navigator & { standalone?: boolean }).standalone === true)
  );
}

function isIosSafari() {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const webkit = /WebKit/.test(ua);
  const notChrome = !/CriOS|FxiOS|EdgiOS/.test(ua);
  return ios && webkit && notChrome;
}

/** Android apps' built-in browsers (WhatsApp, Facebook, Instagram…) cannot install; Chrome can. */
function isAndroidInAppBrowser() {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  return /Android/i.test(ua) && (/; wv\)|FBAN|FBAV|Instagram|Line\/|WhatsApp|Snapchat|TikTok/i.test(ua));
}

/** Opens this same page in Chrome on Android, where Install works in one tap. */
function chromeIntentUrl() {
  const { host, pathname, search } = window.location;
  return `intent://${host}${pathname}${search}#Intent;scheme=https;package=com.android.chrome;end`;
}

type InstallWindow = Window & { __hspInstall?: BeforeInstallPromptEvent | null; __hspInstalled?: boolean };

function useInstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [iosTip, setIosTip] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const w = window as InstallWindow;
    if (isStandalone() || w.__hspInstalled) {
      setInstalled(true);
      setReady(true);
      return;
    }
    setIosTip(isIosSafari());
    // The offer is caught early by a script in app/layout.tsx and kept on window, so every Install
    // button (and pages opened later) can use it.
    setDeferred(w.__hspInstall ?? null);
    setReady(true);

    const onReady = () => setDeferred(w.__hspInstall ?? null);
    function onInstalled() {
      setInstalled(true);
      setDeferred(null);
    }
    window.addEventListener("hsp-install-ready", onReady);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("hsp-install-ready", onReady);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  /** One tap: the phone's own "Install" box, then the icon goes on the home screen. */
  async function install() {
    const w = window as InstallWindow;
    let offer = deferred ?? w.__hspInstall;
    // Chrome can take a moment after the page opens to say the app can be installed: wait for it briefly
    // (still inside the tap) instead of showing the menu steps straight away.
    if (!offer) {
      offer = await new Promise<BeforeInstallPromptEvent | null>((resolve) => {
        const done = () => {
          window.removeEventListener("hsp-install-ready", done);
          window.clearTimeout(timer);
          resolve(w.__hspInstall ?? null);
        };
        const timer = window.setTimeout(done, 3500);
        window.addEventListener("hsp-install-ready", done);
      });
    }
    if (!offer) return "none" as const;
    await offer.prompt();
    const choice = await offer.userChoice;
    // An offer works once; Chrome sends a new one if they said no.
    w.__hspInstall = null;
    setDeferred(null);
    if (choice.outcome === "accepted") {
      w.__hspInstalled = true;
      setInstalled(true);
      return "accepted" as const;
    }
    return "dismissed" as const;
  }

  return { deferred, installed, iosTip, ready, install };
}

/**
 * Install app control — fixed at the bottom of the site only.
 * Users can install or close (X). Closing hides it until they clear site data.
 */
export function InstallAppButton({
  className = "",
  variant = "bar",
  label = "Install app",
  dismissKey = DISMISS_KEY,
}: {
  className?: string;
  variant?: "bar" | "card";
  /** The bar's button text, e.g. "Install your agent dashboard". */
  label?: string;
  /** Where "hide" is remembered, so hiding one install bar does not hide another (agent vs business). */
  dismissKey?: string;
}) {
  const { deferred, installed, iosTip, ready, install } = useInstallPrompt();
  const [showHelp, setShowHelp] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    try {
      setDismissed(localStorage.getItem(dismissKey) === "1");
    } catch {
      setDismissed(false);
    }
  }, [dismissKey]);

  if (!ready || installed || dismissed) return null;

  function dismiss() {
    setDismissed(true);
    try {
      localStorage.setItem(dismissKey, "1");
    } catch {
      /* ignore */
    }
  }

  async function onInstall() {
    if (iosTip) {
      setShowHelp(true);
      return;
    }
    // In WhatsApp, Facebook and similar: open the page in Chrome, where Install is one tap.
    if (isAndroidInAppBrowser()) {
      window.location.href = chromeIntentUrl();
      return;
    }
    setWaiting(true);
    let result: "accepted" | "dismissed" | "none" = "none";
    try {
      result = await install();
    } finally {
      setWaiting(false);
    }
    // Installed, or they pressed Cancel on the phone's own box: nothing more to show.
    if (result === "none") setShowHelp(true);
  }

  // Card: "Install the HotspotPro app" with a line that suits a phone or a computer.
  if (variant === "card") {
    const phone = typeof navigator !== "undefined" && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    return (
      <>
        <div
          data-testid="install-app-card"
          role="dialog"
          aria-label="Install the HotspotPro app"
          className="fixed inset-x-3 bottom-3 z-[200] sm:inset-x-auto sm:right-5 sm:bottom-5 sm:w-[380px] print:hidden"
        >
          <div className="flex items-start gap-3 rounded-2xl border border-line bg-surface p-4 shadow-[0_12px_40px_rgba(26,26,26,0.18)]">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-on-primary">
              <Wifi size={22} strokeWidth={2.6} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-bold text-ink">Install the HotspotPro app</p>
              <p className="mt-0.5 text-sm leading-5 text-muted">
                {phone ? "Add it to your home screen and open it like any other app." : "Open it from your desktop or taskbar in one click."}
              </p>
              <button
                type="button"
                onClick={onInstall}
                className="mt-3 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-bold text-on-primary hover:bg-primary-hover"
              >
                {iosTip ? <Share size={15} /> : <Download size={15} />}
                {waiting ? "Getting ready…" : "Install"}
              </button>
            </div>
            <button type="button" aria-label="Hide install" onClick={dismiss} className="shrink-0 rounded-lg p-1.5 text-muted hover:bg-soft">
              <X size={17} />
            </button>
          </div>
        </div>
        {showHelp ? <InstallHelpSheet ios={iosTip} onClose={() => setShowHelp(false)} /> : null}
      </>
    );
  }

  return (
    <>
      <div
        data-testid="install-app-bar"
        className={
          className ||
          "fixed inset-x-0 bottom-0 z-[200] border-t border-line bg-white/95 p-3 shadow-[0_-8px_24px_rgba(26,26,26,0.08)] backdrop-blur print:hidden"
        }
      >
        <div className="mx-auto flex max-w-lg items-center gap-2">
          <button
            type="button"
            onClick={onInstall}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-on-primary hover:bg-primary-hover"
          >
            {iosTip ? <Share size={16} /> : <Download size={16} />}
            {waiting ? "Getting ready…" : label}
          </button>
          <button
            type="button"
            aria-label="Hide install"
            onClick={dismiss}
            className="shrink-0 rounded-lg border border-line p-2.5 text-muted hover:bg-soft"
          >
            <X size={16} />
          </button>
        </div>
      </div>
      {showHelp ? <InstallHelpSheet ios={iosTip} onClose={() => setShowHelp(false)} /> : null}
    </>
  );
}

function InstallHelpSheet({ ios = false, onClose }: { ios?: boolean; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[250] flex items-end justify-center bg-black/40 p-4 sm:items-center">
      <button type="button" aria-label="Close" className="absolute inset-0 cursor-default" onClick={onClose} />
      <div className="relative z-10 w-full max-w-md rounded-2xl bg-surface p-5 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-bold text-ink">Add HotspotPro icon</h2>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-muted hover:bg-soft">
            <X size={18} />
          </button>
        </div>
        {ios && (
          <p className="mb-3 rounded-lg bg-soft px-3 py-2 text-xs text-ink-2">
            iPhone and iPad do not let any website install with one tap. It takes two taps in Safari:
          </p>
        )}
        {!ios && (
          <p className="mb-3 rounded-lg bg-soft px-3 py-2 text-xs text-ink-2">
            This browser did not offer one-tap install. If HotspotPro is already on your home screen, open it from there.
            Otherwise:
          </p>
        )}
        {ios ? (
          <ol className="list-decimal space-y-2 pl-5 text-sm text-ink-2">
            <li>
              Tap the <strong className="text-ink">Share</strong> button in Safari.
            </li>
            <li>
              Choose <strong className="text-ink">Add to Home Screen</strong>.
            </li>
            <li>Tap Add — HotspotPro appears with your other apps.</li>
          </ol>
        ) : (
          <ol className="list-decimal space-y-2 pl-5 text-sm text-ink-2">
            <li>
              Open this site in <strong className="text-ink">Chrome</strong> or Edge.
            </li>
            <li>
              Tap the browser menu <strong className="text-ink">⋮</strong> (phone) or the install icon in the
              address bar (computer).
            </li>
            <li>
              Choose <strong className="text-ink">Install app</strong> /{" "}
              <strong className="text-ink">Add to Home screen</strong>.
            </li>
          </ol>
        )}
        <button
          type="button"
          onClick={onClose}
          className="mt-5 w-full rounded-xl bg-primary px-4 py-3 text-sm font-bold text-on-primary"
        >
          Got it
        </button>
      </div>
    </div>
  );
}
