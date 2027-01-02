"use client";

// Voucher presets: saved "create vouchers" setups. Make vouchers from one in a click, share it with
// agents, edit or delete it. The new/edit form uses the same green "Fill these" + "Optional" boxes as
// Create vouchers. How customers log in (one code, or username + password) always comes from the
// routers' captive portal, so it is not chosen here.

import { useState, type ReactNode } from "react";
import { useRouter } from "@/components/shared/useAppRouter";
import Link from "@/components/shared/AppLink";
import { Bookmark, Building2, Check, Eye, EyeOff, MoreVertical, Pencil, Plus, Share2, Sparkles, Trash2, X } from "lucide-react";
import { PresetDetails } from "@/components/dashboard/vouchers/PresetPicker";

import { useVoucherRights } from "@/components/dashboard/vouchers/voucherRights";
import { usePortal } from "@/components/shared/portalView";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { DropdownMenuPortal } from "@/components/dashboard/shared/DropdownMenuPortal";
import { localizeAmountString } from "@/components/dashboard/shared/currency";
import { GroupBox, SectionHead } from "@/components/dashboard/packages/formBits";
import { DeletePresetDialog } from "@/components/dashboard/vouchers/DeletePresetDialog";
import { CodeFormatOptions } from "@/components/dashboard/vouchers/CodeFormatOptions";
import { CODE_FORMATS, codeDefaults, codeLengthOf, codeLengthsFor } from "@/components/dashboard/vouchers/codeDefaults";
import { loginMethodForRouterIps, portalLoginLabel } from "@/components/dashboard/vouchers/voucherLoginFromPortal";
import { VOUCHER_BATCH_DEFAULT, VOUCHER_BATCH_MAX } from "@/components/dashboard/vouchers/voucherQuantity";
import { defaultRouterIpsForPackage, lockedRoutersFor, pickableRoutersForPackage } from "@/components/dashboard/vouchers/voucherRouterScope";
import type { VoucherCodeFormat, VoucherPreset } from "@/components/dashboard/shared/types";

type Draft = {
  name: string;
  packageName: string;
  quantity: number;
  codeFormat: VoucherCodeFormat;
  codeLength: number;
  prefix: string;
  isGiveaway: boolean;
  routerIps: string[];
};

const smallSelect = "h-9 rounded-lg border border-line bg-surface px-2 text-sm font-semibold text-ink outline-none focus:border-focus";
const smallInput = "h-9 rounded-lg border border-line bg-surface px-2 text-sm outline-none focus:border-focus";
const primaryBtn =
  "inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50";
const plainBtn = "inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-semibold text-ink-2 hover:bg-soft";

export default function VoucherPresetsPage() {
  const router = useRouter();
  const {
    voucherPresets: allPresets,
    deleteVoucherPreset,
    updateVoucherPreset,
    saveVoucherPreset,
    pushVoucherPresetToAgents,
    removeVoucherPresetPush,
    generateVoucherBatch,
    agents,
    packages,
    getCaptivePortalConfig,
    hotspotPolicySettings,
  } = useDashboard();

  // An agent: their own presets and those shared with them. They change their own; sharing is the business's.
  const portal = usePortal();
  const ordinary = portal && !portal.agent.isDefault ? portal.agent : null;
  const voucherPresets = ordinary ? allPresets.filter((p) => p.ownerAgentId === ordinary.id || p.pushedToAgentIds.includes(ordinary.id)) : allPresets;
  const { make } = useVoucherRights();
  const mayEdit = (p: VoucherPreset) => !ordinary || (portal!.can("voucher.presetsManage") && p.ownerAgentId === ordinary.id);

  const [creatingNew, setCreatingNew] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [sharePanelId, setSharePanelId] = useState<string | null>(null);
  const [previewIds, setPreviewIds] = useState<string[]>([]);
  const [shareAgentIds, setShareAgentIds] = useState<string[]>([]);
  // Agents can't open presets without the voucher.presets permission, so by default sharing also turns it on.
  const [grantAccess, setGrantAccess] = useState(true);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [menuRect, setMenuRect] = useState<DOMRect | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);

  const start = codeDefaults(hotspotPolicySettings);
  const emptyDraft: Draft = {
    name: "",
    packageName: "",
    quantity: VOUCHER_BATCH_DEFAULT,
    codeFormat: start.codeFormat,
    codeLength: start.codeLength,
    prefix: start.prefix,
    isGiveaway: false,
    routerIps: [],
  };

  function loginFor(routerIps: string[]) {
    const result = loginMethodForRouterIps(routerIps, getCaptivePortalConfig);
    return result.ok ? result.loginMethod : "code";
  }

  function submitCreate(draft: Draft) {
    const loginMethod = loginFor(draft.routerIps);
    saveVoucherPreset({ ...draft, name: draft.name.trim(), loginMethod, codeLength: codeLengthOf(draft.codeLength, loginMethod) }, portal?.agent.id);
    setCreatingNew(false);
  }

  function submitEdit(id: string, draft: Draft) {
    const loginMethod = loginFor(draft.routerIps);
    updateVoucherPreset(id, { ...draft, name: draft.name.trim(), loginMethod, codeLength: codeLengthOf(draft.codeLength, loginMethod) });
    setEditingId(null);
  }

  function handleGenerate(preset: VoucherPreset) {
    const batch = generateVoucherBatch({
      packageName: preset.packageName,
      reference: "",
      quantity: preset.quantity,
      codeFormat: preset.codeFormat,
      codeLength: preset.codeLength,
      prefix: preset.prefix,
      note: "",
      isGiveaway: preset.isGiveaway,
      // An agent makes vouchers for their own router.
      routerIps: ordinary ? (ordinary.routerIp ? [ordinary.routerIp] : []) : preset.routerIps,
      assignedAgentIds: [],
      loginMethod: preset.loginMethod,
    });
    if (batch) router.push(`/dashboards/vouchers/batch/${batch.id}`);
  }

  function openShare(id: string) {
    setSharePanelId(sharePanelId === id ? null : id);
    setShareAgentIds([]);
    setGrantAccess(true);
  }

  function confirmShare(id: string) {
    if (shareAgentIds.length === 0) return;
    pushVoucherPresetToAgents(id, shareAgentIds, grantAccess);
    setSharePanelId(null);
    setShareAgentIds([]);
  }

  const formatLabel = (f: VoucherCodeFormat) => CODE_FORMATS.find((x) => x.value === f)?.label.split(" (")[0] ?? f;

  return (
    <section className="mx-auto w-full max-w-4xl">

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-3xl font-black tracking-tight text-ink md:text-4xl">
          Presets
          <InfoTip label="About presets">
            A preset saves a package, how many vouchers, the code style and the routers. Use it to make vouchers in one click, or
            share it so an agent can make the same vouchers from their own dashboard.
          </InfoTip>
        </h1>
        {!creatingNew && (
          <button
            type="button"
            data-testid="preset-new"
            onClick={() => {
              setEditingId(null);
              setCreatingNew(true);
            }}
            disabled={packages.length === 0}
            className={primaryBtn}
          >
            <Plus size={16} />
            New preset
          </button>
        )}
      </div>

      {creatingNew && (
        <div className="mb-5">
          <PresetForm
            title="New preset"
            initial={emptyDraft}
            saveLabel="Save preset"
            onSave={submitCreate}
            onCancel={() => setCreatingNew(false)}
          />
        </div>
      )}

      {voucherPresets.length === 0 && !creatingNew ? (
        <div className="rounded-2xl border border-dashed border-line bg-surface p-10 text-center text-sm text-muted">
          <Bookmark size={22} className="mx-auto mb-2 text-faint" />
          No presets yet.{" "}
          {packages.length > 0 ? (
            <button type="button" onClick={() => setCreatingNew(true)} className="font-semibold text-ink underline">
              Make your first one
            </button>
          ) : (
            <Link href="/dashboards/packages/create" className="font-semibold text-ink underline">
              Make a package first
            </Link>
          )}
        </div>
      ) : (
        <div className="space-y-3" data-testid="preset-list">
          {voucherPresets.map((preset) => {
            if (editingId === preset.id) {
              return (
                <PresetForm
                  key={preset.id}
                  title={`Edit "${preset.name}"`}
                  initial={{
                    name: preset.name,
                    packageName: preset.packageName,
                    quantity: preset.quantity,
                    codeFormat: preset.codeFormat,
                    codeLength: codeLengthOf(preset.codeLength, "credentials"),
                    prefix: preset.prefix,
                    isGiveaway: preset.isGiveaway,
                    routerIps: preset.routerIps,
                  }}
                  saveLabel="Save changes"
                  onSave={(draft) => submitEdit(preset.id, draft)}
                  onCancel={() => setEditingId(null)}
                />
              );
            }
            const sharedAgents = agents.filter((a) => preset.pushedToAgentIds.includes(a.id));
            return (
              <article key={preset.id} data-testid={`preset-${preset.id}`} className="overflow-hidden rounded-2xl border border-line bg-surface">
                <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <p className="text-base font-bold text-ink">{preset.name}</p>
                    <p className="mt-0.5 text-sm text-ink-2">
                      <b>{preset.packageName}</b> · {preset.quantity} vouchers
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px] font-semibold text-muted">
                      <span className="rounded-full bg-soft px-2 py-0.5">
                        {formatLabel(preset.codeFormat)}, {preset.codeLength} long
                      </span>
                      <span className="rounded-full bg-soft px-2 py-0.5">{portalLoginLabel(preset.routerIps, getCaptivePortalConfig)}</span>
                      {preset.isGiveaway && <span className="rounded-full bg-soft px-2 py-0.5">Giveaway</span>}
                      {!portal && sharedAgents.length > 0 && (
                        <span className="rounded-full bg-soft px-2 py-0.5">
                          Shared with {sharedAgents.length} agent{sharedAgents.length === 1 ? "" : "s"}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {make && <button type="button" data-testid="preset-generate" onClick={() => handleGenerate(preset)} className={primaryBtn}>
                      <Sparkles size={15} />
                      Create {preset.quantity}
                    </button>}
                    <button
                      type="button"
                      data-testid="preset-preview-toggle"
                      aria-expanded={previewIds.includes(preset.id)}
                      onClick={() => setPreviewIds((c) => (c.includes(preset.id) ? c.filter((x) => x !== preset.id) : [...c, preset.id]))}
                      className={plainBtn}
                    >
                      {previewIds.includes(preset.id) ? <EyeOff size={15} /> : <Eye size={15} />}
                      Preview
                    </button>
                    {!portal && <button type="button" data-testid="preset-share" onClick={() => openShare(preset.id)} className={plainBtn}>
                      <Share2 size={15} />
                      Share
                    </button>}
                    {mayEdit(preset) && <button
                      type="button"
                      onClick={(event) => {
                        setMenuRect((event.currentTarget as HTMLElement).getBoundingClientRect());
                        setOpenMenuId((current) => (current === preset.id ? null : preset.id));
                      }}
                      className="rounded-xl border border-line bg-surface p-2.5 text-muted hover:bg-soft"
                      aria-label="More actions"
                    >
                      <MoreVertical size={16} />
                    </button>}
                    {openMenuId === preset.id && (
                      <DropdownMenuPortal anchorRect={menuRect} onClose={() => setOpenMenuId(null)} width={170}>
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenuId(null);
                            setCreatingNew(false);
                            setEditingId(preset.id);
                          }}
                          className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm text-ink-2 hover:bg-soft"
                        >
                          <Pencil size={14} /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenuId(null);
                            setDeleteTargetId(preset.id);
                          }}
                          className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm font-semibold text-red-600 hover:bg-red-50"
                        >
                          <Trash2 size={14} /> Delete
                        </button>
                      </DropdownMenuPortal>
                    )}
                  </div>
                </div>

                {previewIds.includes(preset.id) && (
                  <div data-testid="preset-details" className="border-t border-line-soft bg-soft/30 p-4">
                    <PresetDetails preset={preset} />
                  </div>
                )}

                {sharePanelId === preset.id && (
                  <SharePanel
                    preset={preset}
                    agents={agents}
                    selected={shareAgentIds}
                    onToggle={(id) => setShareAgentIds((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]))}
                    grantAccess={grantAccess}
                    onGrantAccess={setGrantAccess}
                    onRemove={(agentId) => removeVoucherPresetPush(preset.id, agentId)}
                    onConfirm={() => confirmShare(preset.id)}
                  />
                )}
              </article>
            );
          })}
        </div>
      )}

      {(() => {
        const target = voucherPresets.find((p) => p.id === deleteTargetId) ?? null;
        return (
          <DeletePresetDialog
            preset={target}
            audience="admin"
            sharedCount={target?.pushedToAgentIds.length ?? 0}
            sharedNames={agents.filter((a) => target?.pushedToAgentIds.includes(a.id)).map((a) => a.name)}
            onCancel={() => setDeleteTargetId(null)}
            onConfirm={() => {
              if (deleteTargetId) deleteVoucherPreset(deleteTargetId);
              setDeleteTargetId(null);
            }}
          />
        );
      })()}
    </section>
  );
}

/** New / edit form: green box (name, package, how many, router) + Optional box (code, giveaway). */
function PresetForm({
  title,
  initial,
  saveLabel,
  onSave,
  onCancel,
}: {
  title: string;
  initial: Draft;
  saveLabel: string;
  onSave: (draft: Draft) => void;
  onCancel: () => void;
}) {
  const { packages, routers, businessLocations, getCaptivePortalConfig } = useDashboard();
  const [d, setD] = useState<Draft>(initial);
  const portalLogin = loginMethodForRouterIps(d.routerIps, getCaptivePortalConfig);
  const login = portalLogin.ok ? portalLogin.loginMethod : "code";
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setD((cur) => ({ ...cur, [key]: value }));

  const pkg = packages.find((p) => p.name === d.packageName);
  const locked = lockedRoutersFor(pkg, routers);
  const pickable = pickableRoutersForPackage(pkg, routers);
  const routerIps = d.packageName && d.routerIps.length === 0 && pickable.length === 1 ? [pickable[0].ip] : d.routerIps;
  const ready = !!d.name.trim() && !!d.packageName && routerIps.length > 0;

  function toggleRouter(ip: string) {
    set("routerIps", d.routerIps.includes(ip) ? d.routerIps.filter((x) => x !== ip) : [...d.routerIps, ip]);
  }

  return (
    <div className="space-y-3 rounded-2xl border border-line bg-surface p-4" data-testid="preset-form">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-black text-ink">{title}</h2>
        <button type="button" onClick={onCancel} aria-label="Close" className="rounded-lg p-1.5 text-muted hover:bg-soft">
          <X size={18} />
        </button>
      </div>

      <GroupBox must note="Fill these, then save.">
        <section className="space-y-3 py-4">
          <SectionHead step={1} must title="Name" />
          <input
            autoFocus
            aria-label="Preset name"
            data-testid="preset-name"
            value={d.name}
            onChange={(e) => set("name", e.target.value)}
            placeholder="e.g. Daily × 50"
            className={`${smallInput} h-10 w-full max-w-sm`}
          />
        </section>
        <section className="py-4">
          <SectionHead step={2} must title="Package" info="Choosing a package fills in its router." />
          <select
            aria-label="Package"
            data-testid="preset-package"
            value={d.packageName}
            onChange={(e) => {
              const next = packages.find((p) => p.name === e.target.value);
              setD((cur) => ({ ...cur, packageName: e.target.value, routerIps: defaultRouterIpsForPackage(next, routers) }));
            }}
            className="h-10 w-full max-w-sm rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-ink outline-none focus:border-focus"
          >
            <option value="" disabled>
              Choose a package
            </option>
            {packages.map((p) => (
              <option key={p.id} value={p.name}>
                {p.name} · {localizeAmountString(p.price)}
              </option>
            ))}
          </select>
        </section>
        <section className="py-4">
          <SectionHead step={3} must title="How many" />
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={1}
              max={VOUCHER_BATCH_MAX}
              aria-label="How many vouchers"
              data-testid="preset-quantity"
              value={d.quantity}
              onChange={(e) => set("quantity", Math.max(1, Math.min(VOUCHER_BATCH_MAX, Math.floor(Number(e.target.value) || 1))))}
              className={`${smallInput} h-10 w-28 text-base font-bold`}
            />
            <span className="text-sm text-muted">vouchers · up to {VOUCHER_BATCH_MAX}</span>
          </div>
        </section>
        <section className="py-4" data-testid="preset-routers">
          <SectionHead step={4} must title="Router" info="Vouchers from this preset only work on these routers." />
          {!d.packageName ? (
            <p className="text-sm text-faint">Choose a package first.</p>
          ) : locked.length > 0 ? (
            <p className="text-sm text-ink-2">
              <b className="text-ink">{locked.map((r) => r.name.split(" (")[0]).join(", ")}</b>
              <span className="text-muted"> · set by the package</span>
            </p>
          ) : pickable.length <= 1 ? (
            <p className="text-sm text-ink-2">
              {routerIps.length ? <b className="text-ink">{pickable[0]?.name.split(" (")[0]}</b> : <span className="text-faint">No router yet.</span>}
            </p>
          ) : (
            <div className="max-h-44 space-y-2 overflow-y-auto rounded-xl border border-line bg-surface p-2.5">
              {[
                ...businessLocations.map((site) => ({ key: site.id, name: site.name, list: pickable.filter((r) => r.siteId === site.id) })),
                { key: "none", name: "No site", list: pickable.filter((r) => !businessLocations.some((s) => s.id === r.siteId)) },
              ]
                .filter((g) => g.list.length > 0)
                .map((g) => (
                  <div key={g.key}>
                    <span className="mb-1 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-ink-2">
                      <Building2 size={11} />
                      {g.name}
                    </span>
                    <div className="grid gap-1 sm:grid-cols-2">
                      {g.list.map((r) => (
                        <label key={r.ip} className="flex items-center gap-2 rounded px-1.5 py-1 text-sm text-ink-2 hover:bg-soft">
                          <input type="checkbox" checked={d.routerIps.includes(r.ip)} onChange={() => toggleRouter(r.ip)} className="h-4 w-4 accent-focus" />
                          {r.name.split(" (")[0]}
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
            </div>
          )}
          {d.packageName && routerIps.length === 0 && <p className="mt-1 text-xs font-semibold text-red-600">Tick at least one router.</p>}
        </section>
      </GroupBox>

      <GroupBox must={false} note="Leave as they are, or change if you need to.">
        <section className="space-y-3 py-4">
          <SectionHead step={5} must={false} title="Code" info="Longer codes are harder to guess. 4 characters can be picked only when the router's login page asks for a username and password. The prefix is one letter or number put in front of every code." />
          <Row label="Length">
            <select aria-label="Code length" value={codeLengthOf(d.codeLength, login)} onChange={(e) => set("codeLength", Number(e.target.value))} className={smallSelect}>
              {codeLengthsFor(login).map((n) => (
                <option key={n} value={n}>
                  {n} characters
                </option>
              ))}
            </select>
          </Row>
          <Row label="Characters">
            <select aria-label="Code characters" value={d.codeFormat} onChange={(e) => set("codeFormat", e.target.value as VoucherCodeFormat)} className={smallSelect}>
              <CodeFormatOptions />
            </select>
          </Row>
          <Row label="Prefix">
            <input aria-label="Prefix" value={d.prefix} maxLength={1} onChange={(e) => set("prefix", e.target.value)} placeholder="None" className={`${smallInput} w-20`} />
          </Row>
        </section>
        <section className="py-4">
          <SectionHead step={6} must={false} title="Giveaway" info="Giveaway vouchers are not counted as sales." />
          <label className="inline-flex items-center gap-2 text-sm text-ink-2">
            <input type="checkbox" checked={d.isGiveaway} onChange={(e) => set("isGiveaway", e.target.checked)} className="h-4 w-4 accent-focus" />
            Mark as giveaway
          </label>
        </section>
      </GroupBox>

      <div className="flex gap-2">
        <button type="button" data-testid="preset-save" disabled={!ready} onClick={() => onSave({ ...d, routerIps })} className={primaryBtn}>
          <Check size={15} />
          {saveLabel}
        </button>
        <button type="button" onClick={onCancel} className={plainBtn}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function SharePanel({
  preset,
  agents,
  selected,
  onToggle,
  grantAccess,
  onGrantAccess,
  onRemove,
  onConfirm,
}: {
  preset: VoucherPreset;
  agents: ReturnType<typeof useDashboard>["agents"];
  selected: string[];
  onToggle: (id: string) => void;
  grantAccess: boolean;
  onGrantAccess: (v: boolean) => void;
  onRemove: (agentId: string) => void;
  onConfirm: () => void;
}) {
  const hasAccess = (a: (typeof agents)[number]) => a.permissions["voucher.presets"] === "Allowed";
  const eligible = agents.filter((a) => !a.isDefault && a.routerIp && preset.routerIps.includes(a.routerIp));
  const shared = agents.filter((a) => preset.pushedToAgentIds.includes(a.id));
  const lacking = eligible.filter((a) => selected.includes(a.id) && !hasAccess(a));

  return (
    <div className="space-y-3 border-t border-line-soft bg-soft/40 p-4" data-testid="preset-share-panel">
      <p className="flex items-center gap-1.5 text-sm font-bold text-ink">
        Share with agents
        <InfoTip label="About sharing">
          Agents on this preset&apos;s routers can then make these exact vouchers from their own dashboard.
        </InfoTip>
      </p>

      {shared.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {shared.map((a) => (
            <span
              key={a.id}
              className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-ink-2"
              title={hasAccess(a) ? "Can use this preset" : "Shared, but they can't open presets yet. Share again to give access."}
            >
              {a.name}
              {!hasAccess(a) && <span className="text-red-600">· no access</span>}
              <button type="button" onClick={() => onRemove(a.id)} aria-label={`Stop sharing with ${a.name}`} className="text-muted hover:text-ink">
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      {eligible.length === 0 ? (
        <p className="text-sm text-faint">No agents on this preset&apos;s routers yet.</p>
      ) : (
        <>
          <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
            {eligible.map((agent) => (
              <label key={agent.id} className="flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink-2">
                <input type="checkbox" checked={selected.includes(agent.id)} onChange={() => onToggle(agent.id)} className="h-4 w-4 accent-focus" />
                <span className="min-w-0 flex-1 truncate">{agent.name}</span>
                {preset.pushedToAgentIds.includes(agent.id) && <span className="text-[10px] font-bold text-[#16a34a]">Shared</span>}
              </label>
            ))}
          </div>
          {lacking.length > 0 && (
            <label className="flex items-start gap-2 text-xs text-ink-2">
              <input type="checkbox" checked={grantAccess} onChange={(e) => onGrantAccess(e.target.checked)} className="mt-0.5 h-4 w-4 accent-focus" />
              Also let {lacking.map((a) => a.name).join(", ")} use presets (otherwise they won&apos;t see it).
            </label>
          )}
          <button type="button" data-testid="preset-share-confirm" onClick={onConfirm} disabled={selected.length === 0} className={primaryBtn}>
            <Share2 size={15} />
            Share with {selected.length || ""} selected
          </button>
        </>
      )}
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid items-center gap-x-3 gap-y-1.5 sm:grid-cols-[7rem_minmax(0,1fr)]">
      <span className="text-sm font-semibold text-ink-2">{label}</span>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}
