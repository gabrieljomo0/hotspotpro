// The sign-in an installer gives a client with the business: their phone (or email) and a default password.
// The installer can read it again until the owner changes it; from then on nobody but the owner knows it.
// Until then the owner's payment details, payouts, staff and sign-in emails stay closed, because the
// installer could be the one signed in.

import crypto from "node:crypto";
import { hashPassword } from "./auth";
import { listAccounts, saveAccount, secretFor, updateTenant, type AccountRecord } from "./store";

const key = () => crypto.createHash("sha256").update(secretFor("default-login", () => crypto.randomBytes(32).toString("hex"))).digest();

/** Easy to read out: no letters or numbers that look alike. */
function newPassword() {
  const letters = "abcdefghjkmnpqrstuvwxyz23456789";
  const part = (n: number) => Array.from({ length: n }, () => letters[crypto.randomInt(letters.length)]).join("");
  return `${part(4)}-${part(4)}-${part(4)}`;
}

/** Gives the account a default password: the one typed, or a new one. Anyone signed in with the old one is out. */
export function setDefaultPassword(account: AccountRecord, typed = "") {
  const password = typed || newPassword(), iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const sealed = Buffer.concat([iv, c.update(password, "utf8"), c.final(), c.getAuthTag()]).toString("base64");
  saveAccount({ ...account, passwordHash: hashPassword(password), passwordPending: true, defaultPassword: sealed, signedOutAt: new Date(Math.floor(Date.now() / 1000) * 1000).toISOString() });
}

/** The default password, while it still works. */
export function readDefaultPassword(account: AccountRecord): string | null {
  if (!account.passwordPending || !account.defaultPassword) return null;
  try {
    const raw = Buffer.from(account.defaultPassword, "base64");
    const d = crypto.createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12));
    d.setAuthTag(raw.subarray(-16));
    return Buffer.concat([d.update(raw.subarray(12, -16)), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/** The owner chose their own password: the installer is out completely, also from access that was open. */
export function ownPasswordChosen(account: AccountRecord) {
  if (account.passwordPending && account.tenantId) updateTenant(account.tenantId, { support: null, supportCode: undefined, supportRequestedAt: undefined });
}

/** Signed in as an owner who still has the default password. */
export function onDefaultLogin(s: { sub: string; role: string; st?: boolean; via?: string; sup?: boolean }) {
  return s.role === "admin" && !s.st && !s.via && !s.sup && listAccounts().some((a) => a.id === s.sub && a.passwordPending === true);
}
