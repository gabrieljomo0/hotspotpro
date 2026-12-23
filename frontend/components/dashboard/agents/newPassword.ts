// A new agent password is shown once, in a pop-up (NewPasswordHost), right after it was made.
export const NEW_PASSWORD_EVENT = "hp-agent-new-password";
export type NewPassword = { name: string; login: string; password: string };

export function showNewPassword(detail: NewPassword) {
  window.dispatchEvent(new CustomEvent<NewPassword>(NEW_PASSWORD_EVENT, { detail }));
}
