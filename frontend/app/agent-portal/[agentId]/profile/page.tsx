"use client";

import { use, useState } from "react";
import { PasswordInput } from "@/components/shared/PasswordInput";
import {
  User,
  Phone,
  MessageCircle,
  Mail,
  MapPin,
  IdCard,
  Camera,
  Lock,
  Check,
  AlertTriangle,
  CircleCheck,
  Upload,
  Wifi,
  Building2,
  LogOut,
} from "lucide-react";

import { signOutAndLeave } from "@/lib/signOut";

import { compressImage } from "@/components/portal/compressImage";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { AgentPortalPage } from "@/components/agent-portal/AgentPortalPage";
import { normalizeUsername, usernameProblem } from "@/components/dashboard/agents/agentSignup";
import { isAgentProfileComplete, missingProfileFields } from "@/components/dashboard/agents/agentPackages";
import { agentTitleOf, type AgentProfile } from "@/components/dashboard/shared/types";

// A single text field with a save button that only appears once the
// value has actually changed, so nothing saves on every keystroke.
function EditableField({
  icon: Icon,
  label,
  value,
  placeholder,
  onSave,
  type = "text",
  testId,
  validate,
  hint,
}: {
  testId?: string;
  validate?: (draft: string) => string | null;
  hint?: string;
  icon: typeof Phone;
  label: string;
  value: string;
  placeholder: string;
  onSave: (value: string) => void;
  type?: string;
}) {
  const [draft, setDraft] = useState(value ?? "");
  const dirty = draft.trim() !== (value ?? "").trim() && draft.trim() !== "";
  const error = validate ? validate(draft) : null;
  return (
    <label className="block" data-testid={testId}>
      <span className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-ink-2">
        <Icon size={13} />
        {label}
      </span>
      <div className="flex gap-2">
        <input
          type={type}
          data-testid={testId ? `${testId}-input` : undefined}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={placeholder}
          className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
        />
        {dirty && (
          <button
            type="button"
            onClick={() => onSave(draft.trim())}
            data-testid={testId ? `${testId}-save` : undefined}
            disabled={!!error}
            className="shrink-0 disabled:opacity-50 rounded-xl bg-primary px-3 text-xs font-bold text-on-primary hover:bg-primary-hover"
          >
            Save
          </button>
        )}
      </div>
      {error && dirty ? (
        <p data-testid={testId ? `${testId}-error` : undefined} className="mt-1 text-xs font-semibold text-ink">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1 text-[11px] text-faint">{hint}</p>
      ) : null}
    </label>
  );
}

// ID card number / date of birth — free to set the first time, locked
// (with a "Request Change" flow through admin) once a value exists.
function LockedField({
  label,
  value,
  onSetInitial,
  onRequestChange,
}: {
  label: string;
  value: string | null;
  onSetInitial: (value: string) => void;
  onRequestChange: (value: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const [requesting, setRequesting] = useState(false);

  if (!value) {
    return (
      <div>
        <span className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-ink-2">
          <Lock size={13} />
          {label}
        </span>
        <div className="flex gap-2">
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={`Enter your ${label.toLowerCase()}`}
            className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
          />
          <button
            type="button"
            disabled={!draft.trim()}
            onClick={() => onSetInitial(draft.trim())}
            className="shrink-0 rounded-xl bg-primary px-3 text-xs font-bold text-on-primary hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            Save
          </button>
        </div>
        <p className="mt-1 text-[11px] text-ink">
          You can set this once, right now. After that, changing it needs admin&apos;s approval.
        </p>
      </div>
    );
  }

  return (
    <div>
      <span className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-ink-2">
        <Lock size={13} />
        {label}
      </span>
      <div className="flex items-center gap-2 rounded-xl bg-soft-2 px-3 py-2.5">
        <span className="flex-1 text-sm font-semibold text-ink">{value}</span>
        <span className="rounded-full bg-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-faint">
          Locked
        </span>
      </div>

      {!requesting ? (
        <button
          type="button"
          onClick={() => {
            setDraft(value);
            setRequesting(true);
          }}
          className="mt-1.5 text-xs font-semibold text-ink hover:underline"
        >
          Request a change from admin
        </button>
      ) : (
        <div className="mt-2 space-y-2 rounded-xl bg-surface p-3">
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
          />
          <div className="flex gap-2">
            <button
              type="button"
              disabled={!draft.trim() || draft.trim() === value}
              onClick={() => {
                onRequestChange(draft.trim());
                setRequesting(false);
              }}
              className="rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-on-primary hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              Send Request
            </button>
            <button
              type="button"
              onClick={() => setRequesting(false)}
              className="rounded-lg bg-soft px-3 py-1.5 text-xs font-bold text-ink-2 hover:bg-soft-2"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function FileSlot({
  icon: Icon,
  label,
  fileName,
  onSelect,
  disabled,
  selfie,
}: {
  icon: typeof IdCard;
  label: string;
  fileName: string | null;
  /** Sends the photo; the answer is what went wrong, or "" when it is saved. */
  onSelect: (file: File) => Promise<string>;
  disabled?: boolean;
  selfie?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <label className={`flex flex-wrap items-center justify-between gap-3 rounded-xl bg-soft-2 px-4 py-3 ${disabled || busy ? "opacity-70" : "cursor-pointer hover:bg-soft"}`}>
      <span className="flex items-center gap-2.5">
        <Icon size={16} className="text-muted" />
        <span className="text-sm text-ink-2">{label}</span>
      </span>
      {busy ? (
        <span className="text-xs font-semibold text-muted">Sending…</span>
      ) : fileName ? (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-soft px-2.5 py-1 text-xs font-bold text-ink">
          <CircleCheck size={12} />
          Submitted
        </span>
      ) : (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-soft px-2.5 py-1 text-xs font-semibold text-muted">
          <Upload size={12} />
          Upload
        </span>
      )}
      <input
        type="file"
        accept="image/*"
        capture={selfie ? "user" : "environment"}
        disabled={disabled || busy}
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          setBusy(true);
          setError("");
          void onSelect(file).then(setError).finally(() => setBusy(false));
        }}
      />
      {error && <span className="basis-full text-xs text-red-600">{error}</span>}
    </label>
  );
}

function ProfilePage({
  agent,
  agentId,
}: {
  agent: AgentProfile;
  agentId: string;
}) {
  const {
    updateAgentContactDetails,
    setInitialIdentityDetails,
    requestAgentDetailChange,
    changeAgentCredentials,
    agents,
    routers: physicalRouters,
    cloudGateways,
    businessLocations,
    hotspotSettings,
    getEffectiveSsid,
    getCaptivePortalConfig,
    updateRouterConfig,
    updateBusinessLocationSsid,
    updateCaptivePortalConfig,
  } = useDashboard();
  // An agent can sell on a router or on a virtual gateway.
  const routers = [...physicalRouters, ...cloudGateways];

  // Network details of this agent's own router: the WiFi name people see
  // when they connect, and the business name shown on the login page.
  const router = routers.find((r) => r.ip === agent.routerIp);
  const site = router?.siteId ? businessLocations.find((b) => b.id === router.siteId) : null;
  const wifiName = router ? getEffectiveSsid(router.ip) : "";
  const wifiSharedByAdmin = !site?.ssidMode || site.ssidMode !== "siteWide" ? hotspotSettings.ssidStrategy === "same" : false;
  const businessName = router ? getCaptivePortalConfig(router.ip).businessNameOverride : "";

  function saveWifiName(value: string) {
    if (!router) return;
    if (site?.ssidMode === "siteWide") updateBusinessLocationSsid(site.id, { siteWideSsid: value });
    else updateRouterConfig(router.ip, { ssid: value });
    updateCaptivePortalConfig(router.ip, { ssid: value });
  }

  const canEdit = agent.permissions["settings.editProfile"] === "Allowed";

  // The photo itself goes to the server, where the owner looks at it; the profile then shows it as submitted.
  async function savePhoto(kind: "idFront" | "idBack" | "face", file: File): Promise<string> {
    const image = await compressImage(file);
    if (!image) return "That file is not a photo we can read. Try another one.";
    try {
      const response = await fetch("/api/agents/id-photo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, image, agentId }),
      });
      const result = (await response.json().catch(() => ({}))) as { fileName?: string; message?: string };
      if (!response.ok || !result.fileName) return result.message ?? "The photo could not be saved. Try again.";
      updateAgentContactDetails(agentId, { [{ idFront: "idFrontFileName", idBack: "idBackFileName", face: "faceCaptureFileName" }[kind]]: result.fileName });
      return "";
    } catch {
      return "No connection to the server. Try again.";
    }
  }
  const canChangePassword = agent.permissions["settings.changePassword"] === "Allowed";
  const complete = isAgentProfileComplete(agent);
  const missing = missingProfileFields(agent);

  const initials = (agent.name || "?").split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordSaved, setPasswordSaved] = useState(false);

  function handlePasswordChange() {
    if (newPassword.length < 6 || newPassword !== confirmPassword) return;
    changeAgentCredentials(agentId, { password: newPassword });
    setNewPassword("");
    setConfirmPassword("");
    setPasswordSaved(true);
    window.setTimeout(() => setPasswordSaved(false), 3000);
  }

  return (
    <section className="w-full">
      <div className="mb-6 flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-surface p-5 shadow-sm">
        <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary text-xl font-black text-on-primary">{initials}</span>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-black text-ink">{agent.name}</h1>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
            <span>{agentTitleOf(agent)}</span>
            {agent.agentCode && <span>{agent.agentCode}</span>}
            {agent.email && (
              <span className="flex items-center gap-1">
                <Mail size={13} /> {agent.email}
              </span>
            )}
          </p>
        </div>
      </div>

      {!complete && !agent.isDefault && (
        <div className="mb-6 rounded-2xl border border-line bg-surface p-5">
          <p className="flex items-center gap-2 text-sm font-bold text-ink">
            <AlertTriangle size={16} />
            Finish your profile
          </p>
          <p className="mt-1 text-xs text-ink">
            Your admin still needs these from you:
          </p>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {missing.map((field) => (
              <li key={field} className="rounded-full bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink">
                {field}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        <article className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
          <div className="px-6 pt-6">
            <h2 className="flex items-center gap-2 text-lg font-bold text-ink"><User size={18} /> Contact details</h2>
          </div>
          <div className="grid gap-4 p-6 sm:grid-cols-2">
            {canEdit ? (
              <>
                <EditableField
                  icon={Phone}
                  label="Phone number"
                  value={agent.phone ?? ""}
                  placeholder="055 123 4567"
                  onSave={(value) => updateAgentContactDetails(agentId, { phone: value })}
                />
                <EditableField
                  icon={MessageCircle}
                  label="WhatsApp number"
                  value={agent.whatsapp ?? ""}
                  placeholder="055 123 4567"
                  onSave={(value) => updateAgentContactDetails(agentId, { whatsapp: value })}
                />
                <EditableField
                  icon={Mail}
                  label="Email"
                  value={agent.email ?? ""}
                  placeholder="you@gmail.com"
                  type="email"
                  onSave={(value) => updateAgentContactDetails(agentId, { email: value })}
                />
                <EditableField
                  icon={MapPin}
                  label="Location"
                  value={agent.location ?? ""}
                  placeholder="Your area"
                  onSave={(value) => updateAgentContactDetails(agentId, { location: value })}
                />
              </>
            ) : (
              <>
                <div>
                  <span className="mb-1.5 block text-sm font-semibold text-ink-2">Phone</span>
                  <p className="text-sm font-semibold text-ink">{agent.phone ?? "Not set"}</p>
                </div>
                <div>
                  <span className="mb-1.5 block text-sm font-semibold text-ink-2">WhatsApp</span>
                  <p className="text-sm font-semibold text-ink">{agent.whatsapp ?? "Not set"}</p>
                </div>
                <div>
                  <span className="mb-1.5 block text-sm font-semibold text-ink-2">Email</span>
                  <p className="text-sm font-semibold text-ink">{agent.email || "Not set"}</p>
                </div>
                <div>
                  <span className="mb-1.5 block text-sm font-semibold text-ink-2">Location</span>
                  <p className="text-sm font-semibold text-ink">{agent.location ?? "Not set"}</p>
                </div>
              </>
            )}
          </div>
        </article>

        <article className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm" data-testid="account-network-card">
          <div className="px-6 pt-6">
            <h2 className="flex items-center gap-2 text-lg font-bold text-ink"><Wifi size={18} /> Username &amp; network</h2>
            <p className="text-xs text-muted">What you sign in with, and the names your customers see.</p>
          </div>
          <div className="grid gap-4 p-6 sm:grid-cols-2">
            {canEdit ? (
              <EditableField
                testId="field-username"
                icon={User}
                label="Username"
                value={agent.username ?? ""}
                placeholder="your.username"
                validate={(draft) => usernameProblem(draft, agents, agentId)}
                onSave={(value) => {
                  const clean = normalizeUsername(value);
                  if (usernameProblem(clean, agents, agentId)) return;
                  changeAgentCredentials(agentId, { username: clean });
                }}
                hint="Lowercase letters, numbers, dots, dashes or underscores."
              />
            ) : (
              <div>
                <span className="mb-1.5 block text-sm font-semibold text-ink-2">Username</span>
                <p className="text-sm font-semibold text-ink">{agent.username}</p>
              </div>
            )}
            {router ? (
              <>
                {canEdit && !wifiSharedByAdmin ? (
                  <EditableField
                    testId="field-wifi"
                    icon={Wifi}
                    label="WiFi network name"
                    value={wifiName}
                    placeholder="My WiFi"
                    onSave={saveWifiName}
                  />
                ) : (
                  <div>
                    <span className="mb-1.5 block text-sm font-semibold text-ink-2">WiFi network name</span>
                    <p data-testid="field-wifi-readonly" className="text-sm font-semibold text-ink">{wifiName}</p>
                    {wifiSharedByAdmin && (
                      <p className="mt-1 text-[11px] text-faint">One name is shared by every network — your admin sets it.</p>
                    )}
                  </div>
                )}
                {canEdit ? (
                  <EditableField
                    testId="field-business"
                    icon={Building2}
                    label="Business name"
                    value={businessName}
                    placeholder="Shown on your login page"
                    onSave={(value) => updateCaptivePortalConfig(router.ip, { businessNameOverride: value, portalNameFrom: value.trim() ? "own" : "" })}
                  />
                ) : (
                  <div>
                    <span className="mb-1.5 block text-sm font-semibold text-ink-2">Business name</span>
                    <p className="text-sm font-semibold text-ink">{businessName || "Not set"}</p>
                  </div>
                )}
              </>
            ) : (
              <p className="text-xs text-faint sm:col-span-2">{agent.isDefault ? "You work on every router. Each router's network name is on its own page." : "No router is assigned to you yet, so there is no network to name."}</p>
            )}
          </div>
        </article>

        {!agent.isDefault && <article className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
          <div className="px-6 pt-6">
            <h2 className="flex items-center gap-2 text-lg font-bold text-ink"><IdCard size={18} /> Identity verification</h2>
            <p className="text-xs text-muted">Needed once, so admin and customers can trust who they&apos;re dealing with.</p>
          </div>
          <div className="space-y-4 p-6">
            <FileSlot
              icon={IdCard}
              label="ID card, front"
              fileName={agent.idFrontFileName}
              disabled={!canEdit}
              onSelect={(file) => savePhoto("idFront", file)}
            />
            <FileSlot
              icon={IdCard}
              label="ID card, back"
              fileName={agent.idBackFileName}
              disabled={!canEdit}
              onSelect={(file) => savePhoto("idBack", file)}
            />
            <FileSlot
              icon={Camera}
              label="Face capture (selfie)"
              fileName={agent.faceCaptureFileName}
              disabled={!canEdit}
              selfie
              onSelect={(file) => savePhoto("face", file)}
            />

            <div className="grid gap-4 border-t border-line-soft pt-4 sm:grid-cols-2">
              <LockedField
                label="ID card number"
                value={agent.ghanaCardNumber}
                onSetInitial={(value) => setInitialIdentityDetails(agentId, value, agent.dateOfBirth ?? "")}
                onRequestChange={(value) => requestAgentDetailChange(agentId, "ghanaCardNumber", value)}
              />
              <LockedField
                label="Date of birth"
                value={agent.dateOfBirth}
                onSetInitial={(value) => setInitialIdentityDetails(agentId, agent.ghanaCardNumber ?? "", value)}
                onRequestChange={(value) => requestAgentDetailChange(agentId, "dateOfBirth", value)}
              />
            </div>
          </div>
        </article>}

        {canChangePassword && (
          <article className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
            <div className="px-6 pt-6">
              <h2 className="flex items-center gap-2 text-lg font-bold text-ink"><Lock size={18} /> Change password</h2>
              <p className="text-xs text-muted">
                {agent.hasChangedDefaultPassword || agent.isDefault
                  ? "Set your own password any time."
                  : "You're still using the default password admin gave you — set your own below."}
              </p>
            </div>
            <div className="space-y-4 p-6">
              <label className="block">
                <span className="mb-1.5 block text-sm font-semibold text-ink-2">New password</span>
                <PasswordInput
                 
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  placeholder="At least 6 characters"
                  className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-sm font-semibold text-ink-2">Confirm new password</span>
                <PasswordInput
                 
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
                />
              </label>
              {newPassword && confirmPassword && newPassword !== confirmPassword && (
                <p className="text-xs font-semibold text-red-600">Passwords don&apos;t match.</p>
              )}
              <button
                type="button"
                disabled={newPassword.length < 6 || newPassword !== confirmPassword}
                onClick={handlePasswordChange}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Check size={14} />
                {passwordSaved ? "Saved!" : "Save New Password"}
              </button>
            </div>
          </article>
        )}
      </div>

      <button
        type="button"
        data-testid="profile-sign-out"
        onClick={() => void signOutAndLeave()}
        className="mt-6 inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-5 py-2.5 text-sm font-bold text-red-600 hover:bg-soft"
      >
        <LogOut size={16} /> Log out
      </button>
    </section>
  );
}

export default function AgentProfilePage({
  params,
}: {
  params: Promise<{ agentId: string }>;
}) {
  const { agentId } = use(params);

  return (
    <AgentPortalPage
      agentId={agentId}
      permissionKey="settings.viewProfile"
      featureLabel="My Profile"
      render={(agent) => <ProfilePage agent={agent} agentId={agentId} />}
    />
  );
}
