"use client";

// Edit an agent's basic details from their own page. Commission and wallet
// have their own tabs, so this stays to who the agent is.

import { useState } from "react";

import { useDashboard } from "../../context/DashboardContext";
import { AGENT_TITLES, type AgentProfile, type AgentStatus, type AgentTitle } from "../../shared/types";
import { emailProblem, usernameProblem } from "../agentSignup";
import { ModalFrame } from "./ModalFrame";

const STATUSES: AgentStatus[] = ["Active", "Suspended", "Deactivated"];

export function EditAgentModal({ agent, onClose }: { agent: AgentProfile; onClose: () => void }) {
  const { updateAgentAdminDetails, setAgentStatus, updateAgentRouter, updateAgentExtraRouters, agents, routers } = useDashboard();
  const [extraRouters, setExtraRouters] = useState<string[]>(agent.routerIps ?? []);
  const [name, setName] = useState(agent.name);
  const [email, setEmail] = useState(agent.email);
  const [username, setUsername] = useState(agent.username);
  const [routerIp, setRouterIp] = useState(agent.routerIp ?? "");
  const [phone, setPhone] = useState(agent.phone ?? "");
  const [location, setLocation] = useState(agent.location ?? "");
  const [status, setStatus] = useState<AgentStatus>(agent.status);
  // "" = no title chosen, so their role shows.
  const [title, setTitle] = useState<AgentTitle | "">(agent.title ?? "");
  const [submitted, setSubmitted] = useState(false);

  const nameError = name.trim() === "" ? "An agent needs a name." : null;
  // Email can stay empty when the agent has a phone (they sign in with it).
  const emailError = !email.trim() && phone.trim() ? null : emailProblem(email, agents, agent.id);
  const usernameError = usernameProblem(username, agents, agent.id);
  const phoneDigits = phone.replace(/[^\d]/g, "");
  const phoneError = phone.trim() !== "" && (phoneDigits.length < 9 || phoneDigits.length > 15) ? "Enter a phone number with 9–15 digits." : null;
  const canChangeStatus = !agent.isDefault && agent.status !== "Pending";

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    if (nameError || phoneError || emailError || usernameError) return;
    const saved = updateAgentAdminDetails(agent.id, { name, phone, location, notes: agent.notes ?? "", email, username, title: title || null });
    if (!saved) return;
    if (routerIp && routerIp !== (agent.routerIp ?? "")) updateAgentRouter(agent.id, routerIp);
    const extra = extraRouters.filter((ip) => ip !== routerIp);
    if (extra.join() !== (agent.routerIps ?? []).join()) updateAgentExtraRouters(agent.id, extra);
    if (canChangeStatus && status !== agent.status) setAgentStatus(agent.id, status);
    onClose();
  }

  const field = (bad: boolean) =>
    `h-11 w-full rounded-xl border bg-white px-3.5 text-sm outline-none focus:border-[#1a1a1a] ${bad ? "border-red-400" : "border-[#e6e6e6]"}`;

  return (
    <ModalFrame title={`Edit ${agent.name}`} subtitle="Agent information" onClose={onClose} widthClass="max-w-xl" testId="edit-agent-modal">
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-[#525252]">
            Agent name <span className="text-red-500">*</span>
          </span>
          <input autoFocus value={name} onChange={(event) => setName(event.target.value)} aria-label="Agent name" className={field(submitted && !!nameError)} />
          {submitted && nameError && <span className="mt-1 block text-xs font-semibold text-red-600">{nameError}</span>}
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-[#525252]">Email</span>
            <input value={email} onChange={(event) => setEmail(event.target.value)} aria-label="Email" className={field(submitted && !!emailError)} />
            {submitted && emailError && <span className="mt-1 block text-xs font-semibold text-red-600">{emailError}</span>}
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-[#525252]">Username</span>
            <input value={username} onChange={(event) => setUsername(event.target.value)} aria-label="Username" className={field(submitted && !!usernameError)} />
            {submitted && usernameError && <span className="mt-1 block text-xs font-semibold text-red-600">{usernameError}</span>}
          </label>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-[#525252]">Phone</span>
            <input value={phone} onChange={(event) => setPhone(event.target.value)} aria-label="Phone" className={field(submitted && !!phoneError)} />
            {submitted && phoneError && <span className="mt-1 block text-xs font-semibold text-red-600">{phoneError}</span>}
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-[#525252]">Location</span>
            <input value={location} onChange={(event) => setLocation(event.target.value)} aria-label="Location" className={field(false)} />
          </label>
        </div>
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-[#525252]">Shown as</span>
          <select
            value={title}
            onChange={(event) => setTitle(event.target.value as AgentTitle | "")}
            aria-label="Shown as"
            data-testid="agent-title"
            className={field(false)}
          >
            <option value="">{agent.role} (default)</option>
            {AGENT_TITLES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-xs text-[#a3a3a3]">
            Only the name shown on their dashboard and in your agent list. It gives no extra access: someone shown as
            Admin or Owner still has only the permissions you set for them.
          </span>
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-[#525252]">Assigned router</span>
          <select value={routerIp} onChange={(event) => setRouterIp(event.target.value)} aria-label="Assigned router" className={field(false)}>
            {!agent.routerIp && <option value="">No router yet</option>}
            {routers.map((router) => (
              <option key={router.ip} value={router.ip}>
                {router.name.split(" (")[0]}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-xs text-[#a3a3a3]">The agent sees only this router (and its site), not the site&apos;s other routers.</span>
        </label>
        {routers.length > 1 && (
          <div data-testid="agent-extra-routers">
            <span className="mb-1.5 block text-sm font-semibold text-[#525252]">Also give this agent</span>
            <div className="max-h-40 space-y-1 overflow-y-auto rounded-xl border border-[#e6e6e6] p-3">
              {routers
                .filter((router) => router.ip !== routerIp)
                .map((router) => (
                  <label key={router.ip} className="flex items-center gap-2 text-sm text-[#525252]">
                    <input
                      type="checkbox"
                      checked={extraRouters.includes(router.ip)}
                      onChange={() => setExtraRouters((list) => (list.includes(router.ip) ? list.filter((ip) => ip !== router.ip) : [...list, router.ip]))}
                    />
                    {router.name.split(" (")[0]}
                  </label>
                ))}
            </div>
            <span className="mt-1 block text-xs text-[#a3a3a3]">Leave all unticked to keep the agent on their one router.</span>
          </div>
        )}
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-[#525252]">Status</span>
          <select
            value={status}
            disabled={!canChangeStatus}
            onChange={(event) => setStatus(event.target.value as AgentStatus)}
            aria-label="Status"
            className={`${field(false)} disabled:bg-[#f4f4f4] disabled:text-[#a3a3a3]`}
          >
            {(canChangeStatus ? STATUSES : [agent.status]).map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
          {!canChangeStatus && (
            <span className="mt-1 block text-xs text-[#a3a3a3]">
              {agent.isDefault ? "The owner profile is always active." : "Approve the application first to change status."}
            </span>
          )}
        </label>
        <p className="rounded-xl bg-[#f7f7f7] px-4 py-3 text-xs text-[#737373]">
          Commission rate, wallet and permissions have their own tabs on this page.
        </p>
        <div className="flex gap-3 pt-1">
          <button type="submit" className="rounded-xl bg-[#1a1a1a] px-6 py-3 text-sm font-bold text-white hover:bg-[#111111]">
            Save changes
          </button>
          <button type="button" onClick={onClose} className="rounded-xl border border-[#e6e6e6] bg-white px-5 py-3 text-sm font-semibold text-[#525252] hover:bg-[#ffffff]">
            Cancel
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}
