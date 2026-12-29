// What the server says about the use of one voucher (GET /api/reports/voucher-usage).

import type { SpeedLimit } from "@/components/dashboard/networkmap/flow";
import type { Balance } from "./BalancePanel";
import type { Device, Opened } from "./DevicesPanel";
import type { HistoryRow } from "./HistoryPanel";
import type { Joined } from "./JoinedPanel";

export type Site = { site: string; kind: string; down: number; up: number; total: number; minutes: number; firstSeen: string; lastSeen: string; busiestHour: string | null };
export type Session = { id: string; startedAt: string; endedAt: string | null; lastUpdate: string; online: boolean; seconds: number; down: number; up: number; mac: string | null; ip: string | null; router: string };
export type UsageData = {
  code: string;
  found: boolean;
  voucher: {
    packageName: string; price: string | null; status: string; generatedAt: string; firstUsedAt: string | null; expiresAt: string | null;
    boundMac: string | null; phone: string | null; password?: string | null; limitBy?: "days" | "data" | "both"; firstRouter?: string | null; removedAt?: string | null;
  } | null;
  totals: { down: number; up: number; seconds: number; sessions: number; sites: number; online: boolean };
  sessions: Session[];
  devices: Device[];
  limit?: SpeedLimit | null;
  /** The server's clock, in ms. */
  now?: number;
  finished?: { from: number; to: number }[];
  sites: Site[];
  tracking: { router: string; lastReport: string; online: number; names: number; sending?: boolean | null; lastTraffic?: string | null }[];
  timeline?: Spell[];
  siteHours?: SiteHour[];
  balance?: Balance | null;
  history?: HistoryRow[];
  joined?: Joined | null;
  opened?: Opened[];
  move?: { can: boolean; until: string | null; allowed: boolean } | null;
  allowance?: { dataBytes: number | null; seconds: number | null; startsAt: string | null; endsAt: string | null };
};
export type SiteHour = { site: string; kind: string; hour: string; bytes: number; minutes: number };
export type Spell = { on: string; off: string | null; lastSeen: string; online: boolean; router: string; bytes: number | null; bytesLeft: number | null };

export const SITE_KIND: Record<string, string> = {
  video: "Video", social: "Social media", messaging: "Messaging & calls", music: "Music", games: "Games",
  betting: "Betting", updates: "Phone & app services", other: "Website", unnamed: "No site name",
};

/** Not a visit: services the phone calls by itself, and addresses only touched in passing. */
export const inBackground = (s: { kind: string; total: number }) => s.kind === "updates" || (s.kind !== "unnamed" && s.total < 50_000);
