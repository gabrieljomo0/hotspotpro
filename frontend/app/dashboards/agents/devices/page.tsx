"use client";

import { confirmThen } from "@/components/dashboard/shared/askConfirm";
import { Smartphone, Ban, CheckCircle2 } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";

export default function DevicesPage() {
  const { agents, setAgentDeviceStatus, forceLogoutAgent } = useDashboard();

  const allDevices = agents.flatMap((agent) =>
    agent.devices.map((device) => ({ agent, device })),
  );

  return (
    <section className="w-full">
      <h2 className="mb-1 text-3xl font-bold tracking-tight md:text-4xl">
        Devices
      </h2>
      <p className="mb-6 max-w-2xl text-sm text-muted md:text-base">
        Every device registered by an agent, across your whole network (
        {allDevices.length} total).
      </p>


      <article className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
        {allDevices.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-faint">
            No devices registered yet.
          </p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="bg-surface text-xs text-muted">
              <tr>
                <th className="px-5 py-3 font-semibold">Agent</th>
                <th className="px-5 py-3 font-semibold">Device</th>
                <th className="px-5 py-3 font-semibold">Browser</th>
                <th className="px-5 py-3 font-semibold">Last Active</th>
                <th className="px-5 py-3 font-semibold">Status</th>
                <th className="px-5 py-3 text-center font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {allDevices.map(({ agent, device }: { agent: (typeof agents)[number]; device: (typeof agents)[number]["devices"][number] }) => (
                <tr key={device.id} className="border-t border-line-soft">
                  <td className="px-5 py-3 font-semibold text-ink">{agent.name}</td>
                  <td className="px-5 py-3 text-ink-2">
                    <span className="inline-flex items-center gap-1.5">
                      <Smartphone size={13} className="text-faint" />
                      {device.deviceName}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-muted">{device.browser}</td>
                  <td className="px-5 py-3 text-muted">{device.lastActive}</td>
                  <td className="px-5 py-3">
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                        device.status === "Active"
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-red-100 text-red-700"
                      }`}
                    >
                      {device.status}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-center">
                    <div className="flex items-center justify-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          device.status === "Active"
                            ? confirmThen(`Block ${device.deviceName}? ${agent.name} can no longer sign in from it.`, "Block", () => setAgentDeviceStatus(agent.id, device.id, "Blocked"))
                            : setAgentDeviceStatus(agent.id, device.id, "Active")
                        }
                        className={`rounded-lg border border-line p-2 hover:bg-soft ${device.status === "Active" ? "tone-red" : "tone-green"}`}
                        title={device.status === "Active" ? "Block device" : "Unblock device"}
                      >
                        {device.status === "Active" ? <Ban size={14} /> : <CheckCircle2 size={14} />}
                      </button>
                      <button
                        type="button"
                        onClick={() => confirmThen(`Sign ${agent.name} out on every device? They have to sign in again everywhere.`, "Sign out", () => forceLogoutAgent(agent.id))}
                        className="tone-red rounded-lg border border-line px-2.5 py-2 text-xs font-semibold hover:bg-soft"
                      >
                        Force Logout
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </article>
    </section>
  );
}
