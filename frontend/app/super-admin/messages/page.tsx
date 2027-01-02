"use client";

// Super admin -> Messages. Everyone you can reach, in four groups:
//   Account holders: business owners who created an account.
//   Agents and installers: the ones businesses added.
//   WiFi clients: everyone who bought a voucher online, at any business.
// Text or email a whole group, the ones you tick, or one person; {name} becomes each one's own name; share the group's WhatsApp invite link, open a WhatsApp
// chat with one person, download the list. Dashboard notices for account holders are on Announcements.

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { Megaphone, MessageCircle, Search, Send } from "lucide-react";

import { askConfirm } from "@/components/dashboard/shared/askConfirm";
import { smsParts } from "@/lib/smsParts";
import { ContactTools } from "../ContactTools";
import { Badge, Card, Loading, Table, Td, api, inputClass, intlDigits, primaryButton, quietButton, useApi, when, PageInfo } from "../ui";

type Holder = { name: string; email: string; phone: string; business: string; tenantId: string; createdAt: string };
type Installer = { name: string; email: string; phone: string; business: string; tenantId: string };
type Client = { phone: string; email: string; business: string; tenantId: string; purchases: number; lastAt: string; optIn: boolean };
type Data = { holders: Holder[]; agents: Installer[]; installers: Installer[]; clients: Client[]; groups: { owners: string; agents: string; installers: string }; emailReady: boolean };
type Audience = "holders" | "agents" | "installers" | "clients";

const LABEL: Record<Audience, string> = { holders: "Account holders", agents: "Agents", installers: "Installers", clients: "WiFi clients" };

export default function MessagesPage() {
  const { data, error } = useApi<Data>("/api/super/contacts", 0);
  const [audience, setAudience] = useState<Audience>("holders");
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");
  const [subject, setSubject] = useState("");
  const [by, setBy] = useState<"sms" | "email">("sms");
  const [addLink, setAddLink] = useState(true);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");
  /** Ticked people. Empty: everybody in the list. */
  const [picked, setPicked] = useState<string[]>([]);
  const box = useRef<HTMLTextAreaElement>(null);

  const all = useMemo(() => {
    if (!data) return [];
    const list: Array<{ key: string; name: string; phone: string; email: string; business: string; extra: string; joinedAt: string | null; ok: boolean }> =
      audience === "holders"
        ? data.holders.map((h, i) => ({ key: `h${i}`, name: h.name, phone: h.phone, email: h.email, business: h.business, extra: "", joinedAt: h.createdAt, ok: true }))
        : audience === "agents" || audience === "installers"
          ? data[audience].map((r, i) => ({ key: `i${i}`, name: r.name, phone: r.phone, email: r.email, business: r.business, extra: "", joinedAt: null, ok: true }))
          : data.clients.map((c, i) => ({ key: `c${i}`, name: "", phone: c.phone, email: c.email, business: c.business, extra: `${c.purchases} purchase${c.purchases === 1 ? "" : "s"} · last ${when(c.lastAt)}`, joinedAt: null, ok: c.optIn }));
    return list;
  }, [data, audience]);
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all.filter((r) => !q || `${r.name} ${r.phone} ${r.email} ${r.business}`.toLowerCase().includes(q));
  }, [all, query]);

  if (!data) return <Loading error={error} />;

  const link = audience === "holders" ? data.groups.owners || data.groups.installers : audience === "clients" ? "" : data.groups[audience]; // people who buy WiFi join no group
  const email = by === "email";
  // Somebody ticked stays chosen while the search changes: only then can people be gathered from several searches.
  const everyone = data[audience].length;
  const to = picked.length ? all.filter((r) => picked.includes(r.key)) : rows;
  const some = picked.length > 0 || !!query.trim();
  const emails = [...new Set(to.filter((r) => r.ok).map((r) => r.email.trim().toLowerCase()).filter((e) => e.includes("@")))];
  const reachable = email ? emails.length : new Set(to.filter((r) => r.ok).map((r) => intlDigits(r.phone)).filter((p) => p.length >= 9)).size;

  const extra = addLink && link ? ` Join our WhatsApp group: ${link}` : "";
  const { parts } = smsParts(`HotspotPro: ${message.trim()}${extra}`);
  const fillFor = (r: { name: string; business: string }) => message.trim().replaceAll("{name}", r.name.split(" ")[0] || "there").replaceAll("{business}", r.business);
  const tick = (key: string) => setPicked((l) => (l.includes(key) ? l.filter((k) => k !== key) : [...l, key]));
  const tickable = rows.filter((r) => r.ok && (email ? r.email : r.phone));
  const allTicked = tickable.length > 0 && tickable.every((r) => picked.includes(r.key));

  async function send() {
    if (email && subject.trim().length < 3) return setResult("Write the subject first.");
    if (message.trim().length < 5) return setResult("Write the message first.");
    if (email && /\{(name|business)\}/.test(message)) return setResult("{name} and {business} are filled in for SMS only. Take them out of the email.");
    const first = to.find((r) => r.ok);
    if (reachable > 1 && !(await askConfirm(`Send this ${email ? "email" : "text"} to ${reachable} people?${email ? "" : ` It uses about ${reachable * parts} SMS from your account.`}`, `Send to ${reachable}`, { calm: true }))) return;
    setBusy(true);
    setResult("");
    try {
      const text = addLink && link ? `${message.trim()}${email ? "\n\n" : " "}Join our WhatsApp group: ${link}` : message.trim();
      const r = await api<{ sent: number; skipped: number; failed: number; detail?: string }>("/api/super/contacts", {
        method: "POST",
        body: JSON.stringify(email ? { audience, channel: "email", subject, message: text, emails: some ? emails : undefined } : { audience, message: text, phones: some ? [...new Set(to.filter((x) => x.phone).map((x) => x.phone))] : undefined }),
      });
      setResult(`Sent to ${r.sent === 1 && reachable === 1 && first?.name ? first.name : r.sent}.${r.skipped ? ` ${r.skipped} skipped (did not agree to messages).` : ""}${r.failed ? ` ${r.failed} failed (${r.detail || "check your SMS account"}).` : ""}`);
      if (r.sent) { setMessage(""); setPicked([]); }
    } catch (e) {
      setResult(e instanceof Error ? e.message : "Could not send.");
    }
    setBusy(false);
  }

  return (
    <>
      <PageInfo>Reach the people on HotspotPro: account holders (businesses that created an account), agents, installers, and WiFi clients (everyone who bought a voucher
        online, also in the list when they did not agree to messages). Press Text beside one person, or tick several; with nobody ticked it goes to everybody in the list. The WhatsApp button beside a person opens a chat with the message you wrote. Texts go through your own SMS account and start with &quot;HotspotPro:&quot;. Connect it, and email, under Message setup.</PageInfo>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {(Object.keys(LABEL) as Audience[]).map((a) => {
          const n = data[a].length;
          return (
            <button
              key={a}
              type="button"
              data-testid={`aud-${a}`}
              onClick={() => {
                setAudience(a);
                setPicked([]);
                if (a === "clients") setMessage((m) => m.slice(0, 300));
                setResult("");
              }}
              className={`rounded-xl border p-4 text-left ${audience === a ? "border-focus bg-surface ring-1 ring-focus" : "border-line bg-surface hover:bg-soft"}`}
            >
              <p className="text-xs font-semibold text-muted">{LABEL[a]}</p>
              <p className="text-2xl font-bold text-ink">{n}</p>
            </button>
          );
        })}
      </div>

      <Card>
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-bold text-ink">
              {email ? "Email" : "Text"} {picked.length === 1 ? to[0]?.name || to[0]?.phone : picked.length ? `the ${picked.length} ticked` : query.trim() ? `the ${rows.length} shown` : `all ${everyone} ${LABEL[audience].toLowerCase()}`} ({reachable} with {email ? "an email" : "a number"}{audience === "clients" ? " who agreed to messages" : ""})
            </p>
            {picked.length > 0 && <button type="button" onClick={() => setPicked([])} className="text-xs font-semibold text-muted underline" data-testid="untick">Everybody instead</button>}
            <span className="inline-flex overflow-hidden rounded-lg border border-line-strong text-sm font-semibold">
              {(["sms", "email"] as const).map((x) => (
                <button key={x} type="button" aria-pressed={by === x} data-testid={`by-${x}`} onClick={() => { setBy(x); setResult(""); if (x === "sms") setMessage((m) => m.slice(0, 300)); }} className={`px-3 py-1.5 ${by === x ? "bg-primary text-on-primary" : "bg-surface text-ink-2 hover:bg-soft"}`}>
                  {x === "sms" ? "SMS" : "Email"}
                </button>
              ))}
            </span>
            {audience === "holders" && (
              <Link href="/super-admin/announcements" className="ml-auto inline-flex items-center gap-1 text-sm font-semibold text-ink hover:underline">
                <Megaphone size={14} /> Dashboard notice instead
              </Link>
            )}
          </div>
          {email && <input value={subject} maxLength={120} onChange={(e) => setSubject(e.target.value)} placeholder="Subject" aria-label="Subject" className={inputClass} data-testid="broadcast-subject" />}
          <textarea
            ref={box}
            data-testid="broadcast-message"
            value={message}
            onChange={(e) => setMessage(e.target.value.slice(0, email ? 5000 : 300))}
            rows={email ? 5 : 2}
            placeholder={audience === "clients" ? "e.g. Get 10% more data this weekend on any HotspotPro WiFi." : "e.g. New: routers can now copy their login page design. Update from your dashboard."}
            className={inputClass}
          />
          <div className="flex flex-wrap items-center gap-3">
            {link ? (
              <label className="inline-flex items-center gap-2 text-sm text-ink-2">
                <input type="checkbox" checked={addLink} onChange={(e) => setAddLink(e.target.checked)} /> Add the WhatsApp group invite link
              </label>
            ) : audience !== "clients" && (
              <span className="text-xs text-muted">
                No WhatsApp group link for {LABEL[audience].toLowerCase()} yet. Add it in <Link href="/super-admin/settings" className="font-semibold underline">Settings</Link>.
              </span>
            )}
            {email && !data.emailReady && <span className="text-xs text-muted">Email is not set up. <Link href="/super-admin/message-setup" className="font-semibold underline">Set it up</Link></span>}
            {!email && message.trim() && <span className="text-xs text-muted" data-testid="sms-cost">{parts} SMS each{audience !== "clients" && " · {name} and {business} are filled in for each person"}</span>}
            {result && <span className="text-sm font-semibold text-ink">{result}</span>}
            <button type="button" data-testid="broadcast-send" disabled={busy || reachable === 0 || (email && !data.emailReady)} onClick={() => void send()} className={`ml-auto inline-flex items-center gap-1.5 ${primaryButton}`}>
              <Send size={14} /> {busy ? "Sending…" : `Send to ${reachable}`}
            </button>
          </div>
        </div>
      </Card>

      <div className="my-4 flex flex-wrap gap-2">
        <div className="relative min-w-[240px] flex-1">
          <Search size={16} className="absolute left-3 top-3 text-faint" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name, number, email or business" className={`${inputClass} pl-9`} />
        </div>
        <ContactTools people={(picked.length ? to : rows).map((r) => ({ name: r.name, phone: r.phone, email: r.email, type: LABEL[audience], business: r.business, joinedAt: r.joinedAt }))} title={LABEL[audience]} />
      </div>

      <label className="mb-2 flex items-center gap-2 px-1 text-sm font-semibold text-ink-2"><input type="checkbox" className="h-4 w-4" checked={allTicked} disabled={!tickable.length} data-testid="tick-all" onChange={() => setPicked((l) => (allTicked ? l.filter((k) => !tickable.some((r) => r.key === k)) : [...new Set([...l, ...tickable.map((r) => r.key)])]))} /> Tick {query.trim() ? "the ones shown" : "all"}{picked.length > 0 && ` · ${picked.length} ticked`}</label>
      <Card flush>
        <Table head={audience === "clients" ? ["", "Number", "Email", "Business", "Purchases", "Messages", ""] : ["", "Name", "Number", "Email", "Business", ""]} empty={rows.length ? undefined : "No one here yet."}>
          {rows.map((r) => (
            <tr key={r.key} data-testid="person">
              <Td><input type="checkbox" aria-label={`Choose ${r.name || r.phone || r.email}`} checked={picked.includes(r.key)} disabled={!r.ok || !(email ? r.email : r.phone)} onChange={() => tick(r.key)} className="h-4 w-4" /></Td>
              {audience === "clients" ? (
                <>
                  <Td className="font-mono font-semibold text-ink">{r.phone}</Td>
                  <Td>{r.email || "—"}</Td>
                  <Td>{r.business}</Td>
                  <Td>{r.extra}</Td>
                  <Td>{r.ok ? <Badge tone="green">Agreed</Badge> : <Badge tone="grey">No</Badge>}</Td>
                </>
              ) : (
                <>
                  <Td className="font-semibold text-ink">{r.name || "—"}</Td>
                  <Td className="font-mono">{r.phone || "—"}</Td>
                  <Td>{r.email || "—"}</Td>
                  <Td>{r.business}</Td>
                </>
              )}
              <Td>
                <span className="flex items-center justify-end gap-2">
                {r.ok && intlDigits(r.phone) && <button type="button" className={`${quietButton} py-1.5!`} data-testid="text-one" onClick={() => { setBy("sms"); setMessage((m) => m.slice(0, 300)); setPicked([r.key]); setResult(""); box.current?.scrollIntoView({ block: "center" }); box.current?.focus(); }}>Text</button>}
                {intlDigits(r.phone) ? (
                  <a href={`https://wa.me/${intlDigits(r.phone)}${message.trim() ? `?text=${encodeURIComponent(fillFor(r))}` : ""}`} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${r.phone}`} className="inline-flex rounded-md border border-line p-1.5 text-ink-2 hover:bg-soft">
                    <MessageCircle size={14} />
                  </a>
                ) : null}
                </span>
              </Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
