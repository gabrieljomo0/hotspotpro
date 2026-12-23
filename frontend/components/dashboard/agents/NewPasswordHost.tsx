"use client";

// Shows an agent's new temporary password once, right after "Reset password". Mounted in the dashboard shell.

import { useEffect, useState } from "react";
import { Copy } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import { ModalFrame } from "./detail/ModalFrame";
import { NEW_PASSWORD_EVENT, type NewPassword } from "./newPassword";

export function NewPasswordHost() {
  const { showToast } = useDashboard();
  const [shown, setShown] = useState<NewPassword | null>(null);

  useEffect(() => {
    const onNew = (event: Event) => setShown((event as CustomEvent<NewPassword>).detail);
    window.addEventListener(NEW_PASSWORD_EVENT, onNew);
    return () => window.removeEventListener(NEW_PASSWORD_EVENT, onNew);
  }, []);

  if (!shown) return null;

  async function copy() {
    if (!shown) return;
    try {
      await navigator.clipboard.writeText(`Sign in at ${window.location.origin}/login\nEmail: ${shown.login}\nNew password: ${shown.password}`);
      showToast("Login details copied.");
    } catch {
      showToast("Couldn't copy automatically. Select and copy the details shown.");
    }
  }

  return (
    <ModalFrame title="New password" subtitle={`${shown.name}'s old password no longer works`} onClose={() => setShown(null)} testId="agent-new-password">
      <div className="space-y-4">
        <div className="space-y-1.5 rounded-xl border border-line bg-surface px-5 py-4 text-sm text-ink-2">
          <p>
            <span className="text-muted">Sign in with: </span>
            <strong>{shown.login}</strong>
          </p>
          <p>
            <span className="text-muted">New password: </span>
            <strong className="font-mono" data-testid="new-password">{shown.password}</strong>
          </p>
        </div>
        <p className="text-xs text-muted">This is the only time it is shown. Give it to {shown.name}; they can change it after signing in.</p>
        <div className="flex gap-3">
          <button type="button" onClick={() => void copy()} className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover">
            <Copy size={15} />
            Copy login details
          </button>
          <button type="button" onClick={() => setShown(null)} className="rounded-xl border border-line bg-surface px-5 py-3 text-sm font-semibold text-ink-2">
            Done
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}
