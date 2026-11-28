// One-time HTTP auto-login page for phones that entered a voucher on the HTTPS site portal.
// iOS/Android captive sheets often block HTTPS→HTTP form POSTs; navigating to an HTTP
// page on the gateway that auto-submits to MikroTik /login works reliably.

import { getState, setState } from "./store";

export type LoginTicket = {
  id: string;
  token: string;
  username: string;
  password: string;
  at: number;
  fetchedAt?: number;
};

type TicketFile = Record<string, LoginTicket>;

function tickets(): TicketFile {
  const value = getState("loginTickets")?.value;
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as TicketFile;
}

function save(file: TicketFile) {
  setState("loginTickets", file, "server");
}

/** Drops tickets older than 5 minutes. Returns true when something was dropped. */
function prune(file: TicketFile, now: number): boolean {
  let dropped = false;
  for (const [id, row] of Object.entries(file)) {
    if (now - (row.at || 0) > 5 * 60_000) {
      delete file[id];
      dropped = true;
    }
  }
  return dropped;
}

export function createLoginTicket(token: string, username: string, password: string, now = Date.now()): LoginTicket {
  const file = tickets();
  prune(file, now);
  const id = `t${now.toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const ticket: LoginTicket = {
    id,
    token,
    username: username.slice(0, 64),
    password: password.slice(0, 64),
    at: now,
  };
  // Every ticket has its own page on the router (hp-go-<id>.html), so customers connecting at the
  // same time no longer replace each other's ticket.
  file[id] = ticket;
  save(file);
  return ticket;
}

export function getLoginTicket(id: string, token?: string): LoginTicket | null {
  const file = tickets();
  // Saved only when something expired: the portal asks every 0.5s while a login waits.
  if (prune(file, Date.now())) save(file);
  const row = file[id];
  if (!row) return null;
  if (token && row.token !== token) return null;
  return row;
}

export function markLoginTicketFetched(id: string) {
  const file = tickets();
  const row = file[id];
  if (!row) return;
  row.fetchedAt = Date.now();
  file[id] = row;
  save(file);
}

/** Tickets still waiting for this router (each needs its page on the router). */
export function openTicketsForToken(token: string): LoginTicket[] {
  const file = tickets();
  prune(file, Date.now());
  return Object.values(file).filter((row) => row.token === token);
}

/** The router file name of a ticket's auto-login page (served at http://<gateway>/<name>). */
export function autoLoginPageName(ticketId: string): string {
  return `hp-go-${ticketId.replace(/[^A-Za-z0-9]/g, "")}.html`;
}

/**
 * Remove auto-login pages of tickets that are no longer open (and the old shared hp-go.html), from
 * every page folder. Pages of open tickets are kept, so a phone about to open one never finds it gone.
 */
export function autoLoginCleanupLine(openIds: string[]): string {
  const keep = openIds.length > 0 ? `{${openIds.map((id) => `"${autoLoginPageName(id)}"`).join(";")}}` : `[:toarray ""]`;
  return `:do { :local hpKeep ${keep}; :foreach f in=[/file find where name~"hp-go"] do={ :local n [/file get $f name]; :local ok false; :foreach k in=$hpKeep do={ :if ([:typeof [:find $n $k]] = "num") do={ :set ok true } }; :if (!$ok) do={ /file remove $f } } } on-error={ }`;
}

export function latestTicketForToken(token: string): LoginTicket | null {
  const file = tickets();
  prune(file, Date.now());
  let best: LoginTicket | null = null;
  for (const row of Object.values(file)) {
    if (row.token !== token) continue;
    if (!best || row.at > best.at) best = row;
  }
  return best;
}

function escAttr(value: string) {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * HTML stored in the router's hotspot folder; MikroTik expands $(link-login-only).
 * Plain HTTP-PAP only — CHAP hashes here were bouncing phones back to the portal
 * when md5.js failed to load or chap-id was advertised.
 */
export function autoLoginHtml(username: string, password: string): string {
  const userAttr = escAttr(username);
  const passAttr = escAttr(password);
  // dst must not hardcode 10.10.0.1 — custom hotspot LAN / other gateways then bounce after login.
  // MikroTik expands $(link-orig-esc); fall back to status page on this gateway.
  return `<!DOCTYPE html><html><!-- HotspotPro designed-portal --><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="pragma" content="no-cache"><title>Connecting…</title><style>body{margin:0;font-family:system-ui,sans-serif;background:#eff6ff;color:#2563eb;display:flex;min-height:100vh;align-items:center;justify-content:center}p{color:#3b82f6}</style><script>function go(){try{document.login.submit()}catch(e){}}</script></head><body onload="go()"><main><p>Connecting to WiFi…</p><form name="login" method="post" action="$(link-login-only)"><input type="hidden" name="username" value="${userAttr}"><input type="hidden" name="password" value="${passAttr}"><input type="hidden" name="dst" value="$(link-orig-esc)"><input type="hidden" name="popup" value="false"><noscript><button type="submit">Connect</button></noscript></form></main></body></html>\n`;
}

/**
 * RouterOS lines that download the auto-login page onto the hotspot HTML folder.
 * Jobs: hardFail=true so Connect does not open a missing page.
 * Check-in: hardFail=false — never :error (that aborted the rest of control and orphaned jobs).
 */
export function autoLoginFetchLines(origin: string, token: string, ticketId: string, hardFail = true): string[] {
  if (!origin || !token || !ticketId) return [];
  const tls = origin.startsWith("https://") ? " check-certificate=no" : "";
  const url = `${origin}/api/provision/${token}/hp-go.html?t=${encodeURIComponent(ticketId)}`;
  const name = autoLoginPageName(ticketId);
  // Its own file per ticket, never deleted while the ticket is open: a shared hp-go.html was removed
  // and re-downloaded on every check-in, and a phone arriving in that gap got the router's
  // "404 Not Found" after tapping Connect. All four page folders, so it is there whichever folder the
  // hotspot uses (normal or offline); a router without flash/ just fails those, harmlessly.
  const dirs = ["hotspot", "flash/hotspot", "hotspot-offline", "flash/hotspot-offline"];
  const present = dirs.map((d) => `[:len [/file find where name="${d}/${name}"]] > 0`).join(" || ");
  const missing = hardFail
    ? `:put "HotspotPro: CRITICAL — ${name} missing after download"; :log warning "HotspotPro: ${name} missing"; :error "hp-go missing"`
    : `:put "HotspotPro: ${name} not on router yet — will retry next check-in"; :log warning "HotspotPro: ${name} missing (soft)"`;
  return [
    `# HotspotPro auto-login page ${name}`,
    `:do { :if (!(${present})) do={ ${dirs.map((d) => `:do { /tool fetch url="${url}" dst-path="${d}/${name}"${tls} } on-error={ }`).join("; ")}; :delay 1s } } on-error={ }`,
    `:do { :if (${present}) do={ :put "HotspotPro: ${name} ready for Connect" } else={ ${missing} } } on-error={ ${hardFail ? ':error "hp-go missing"' : ':log warning "HotspotPro: hp-go check failed"'} }`,
  ];
}
