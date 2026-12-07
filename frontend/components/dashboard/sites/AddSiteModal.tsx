"use client";

import { useState, type FormEvent } from "react";
import { X } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { AssignSystemUsersField } from "@/components/dashboard/settings/AssignSystemUsersField";

export function AddSiteModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated?: (siteId: string) => void;
}) {
  const { addBusinessLocation, setSystemUsersFor } = useDashboard();
  const [newSiteName, setNewSiteName] = useState("");
  const [userIds, setUserIds] = useState<string[]>([]);

  function handleAddSite(event: FormEvent) {
    event.preventDefault();
    if (!newSiteName.trim()) return;
    const site = addBusinessLocation(newSiteName.trim());
    if (userIds.length) setSystemUsersFor({ siteId: site.id }, userIds);
    setNewSiteName("");
    onCreated?.(site.id);
    onClose();
  }

  return (
    <div className="fixed inset-0 z-[220] flex items-center justify-center bg-slate-950/50 p-4">
      <button type="button" aria-label="Close" className="absolute inset-0" onClick={onClose} />
      <div className="relative z-10 w-full max-w-md rounded-2xl bg-surface p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-bold text-ink">Add Site</h3>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-muted hover:bg-surface">
            <X size={18} />
          </button>
        </div>
        <form onSubmit={handleAddSite} className="space-y-4">
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-ink-2">Site / business name</span>
            <input
              required
              value={newSiteName}
              onChange={(event) => setNewSiteName(event.target.value)}
              placeholder="e.g. Accra Mall Branch"
              className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-blue-500"
            />
          </label>
          <AssignSystemUsersField what="site" value={userIds} onChange={setUserIds} />
          <div className="flex gap-3">
            <button type="submit" className="rounded-xl bg-blue-500 px-5 py-3 text-sm font-bold text-white hover:bg-blue-600">
              Add Site
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-line bg-surface px-5 py-3 text-sm font-bold text-ink-2 hover:bg-surface"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
