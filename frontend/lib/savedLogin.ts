// "Remember password" on the sign-in pages.
//
// The password itself is never kept by this site: it is handed to the phone's or browser's own password manager
// (locked with the phone), which fills it in next time. Here only the email or phone is remembered.
// Chrome, Edge and Android can be asked to save; Safari and Firefox offer it themselves when a form is sent.

type StoredPassword = Credential & { password?: string };
type PasswordCredentialMaker = new (data: { id: string; password: string; name?: string }) => Credential;

// Without the "hotspotpro:" prefix: signing in and out clears those (localCache.ts).
const KEY = "hotspotpro-remember-login";
const maker = () => (typeof window === "undefined" ? undefined : (window as unknown as { PasswordCredential?: PasswordCredentialMaker }).PasswordCredential);

/** `where` keeps the learning account apart from the business one. null: they chose not to be remembered. */
export function rememberedLogin(where = "account"): { on: boolean; login: string } {
  try {
    const saved = window.localStorage.getItem(`${KEY}:${where}`);
    return { on: saved !== "off", login: saved && saved !== "off" ? saved : "" };
  } catch {
    return { on: true, login: "" };
  }
}

/** After a sign-in that worked. Never holds the sign-in up for long, and never fails it. */
export async function rememberSignIn(remember: boolean, login: string, password: string, where = "account") {
  try {
    window.localStorage.setItem(`${KEY}:${where}`, remember && login ? login : "off");
  } catch {
    /* private window: the password manager can still save it */
  }
  const Password = maker();
  if (!remember || !login || !password || !Password || !navigator.credentials) return;
  try {
    await Promise.race([navigator.credentials.store(new Password({ id: login, password, name: login })), new Promise((r) => window.setTimeout(r, 1500))]);
  } catch {
    /* they said no, or saving is switched off on this phone */
  }
}

/** The saved email and password, when this phone has them. The browser may ask which one to use. */
export async function savedPassword(): Promise<{ login: string; password: string } | null> {
  if (!maker() || !navigator.credentials) return null;
  try {
    const found = (await navigator.credentials.get({ password: true, mediation: "optional" } as CredentialRequestOptions)) as StoredPassword | null;
    return found?.type === "password" && found.password ? { login: found.id, password: found.password } : null;
  } catch {
    return null;
  }
}
