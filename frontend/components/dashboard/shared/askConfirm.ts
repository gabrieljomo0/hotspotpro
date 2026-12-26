// An in-app replacement for the browser's confirm() box.
//   askConfirm("Delete this router? This cannot be undone.").then((ok) => ok && doIt());
//   confirmThen("Delete this router? This cannot be undone.", "Delete", doIt);
// The pop-up itself is drawn by <ConfirmHost /> in the root layout, so it works on every page.

export const CONFIRM_EVENT = "hotspotpro:confirm";

export type ConfirmRequest = {
  message: string;
  confirmLabel?: string;
  /** When set, the person must type this code before the confirm button works. */
  code?: string;
  /** Nothing is taken away (send, renew, activate): no red. */
  calm?: boolean;
  resolve: (ok: boolean) => void;
};

let hostMounted = false;
export function setHostMounted(value: boolean) {
  hostMounted = value;
}

/** A random 6-digit code for askConfirm's `code`, so a delete can't happen by a stray click. */
export function makeConfirmCode(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export function askConfirm(message: string, confirmLabel?: string, options?: { code?: string; calm?: boolean }): Promise<boolean> {
  return new Promise((resolve) => {
    // Nothing to draw the pop-up: do not go ahead with the action.
    if (!hostMounted) {
      resolve(false);
      return;
    }
    window.dispatchEvent(new CustomEvent<ConfirmRequest>(CONFIRM_EVENT, { detail: { message, confirmLabel, code: options?.code, calm: options?.calm, resolve } }));
  });
}

/** Ask first; only a yes does it. */
export function confirmThen(message: string, confirmLabel: string, act: () => unknown) {
  void askConfirm(message, confirmLabel).then((ok) => { if (ok) void act(); });
}
