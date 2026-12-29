"use client";

// Packages: every action that can be taken on a package (create, edit,
// hide/disable, delete, duplicate, expire its vouchers). The `packages`
// list itself is NOT owned by this hook — it's declared in the main
// DashboardContext and passed in, because useAgentState also needs to read
// it (for wallet-funding price checks), and useAgentState has to run
// before this hook (this hook needs currentAgentId, which comes from
// useAgentState's return value) — so packages/setPackages have to exist
// before either hook is called.
//
// showToast/logActivity are passed in (from useNotifications). setVouchers
// is passed in too — expiring a package's vouchers needs to update voucher
// state, which still lives in the main DashboardContext for now.

import { freePackageName } from "../packages/packageCustomers";
import { durationLabel } from "../packages/duration";
import { speedLabel } from "@/components/dashboard/packages/speedInput";
import type { Package, PackageInput, PackageStatus, Voucher, VoucherBatch } from "../shared/types";
import { DEFAULT_AGENT_ID } from "./utils";
import type { Dispatch, SetStateAction } from "react";
import type { PackageAction, PackageGuard } from "../agents/agentPackages";
import { reconcileBatchesFromVouchers } from "../vouchers/reconcileBatches";

// A business makes its own packages. (No sample packages.)
export const initialPackages: Package[] = [];


const ACTION_VERB: Record<PackageAction, string> = {
  create: "create packages",
  edit: "edit this package",
  disableDelete: "disable or delete this package",
  duplicate: "duplicate this package",
  push: "push packages to agents",
};

/** A renamed package keeps its old names, so a voucher the server still has under one keeps working. */
export function formerNamesOf(pkg: Package, name: string): { formerNames?: string[] } {
  if (pkg.name === name) return {};
  return { formerNames: [pkg.name, ...(pkg.formerNames ?? []).filter((n) => n !== name && n !== pkg.name)].slice(0, 5) };
}

export function usePackageState(
  showToast: (message: string) => void,
  logActivity: (category: "Package", message: string) => void,
  currentAgentId: string,
  packages: Package[],
  setPackages: Dispatch<SetStateAction<Package[]>>,
  setVouchers: Dispatch<SetStateAction<Voucher[]>>,
  setVoucherBatches: Dispatch<SetStateAction<VoucherBatch[]>>,
  actingAgentLabel: string | null = null,
  canAct: PackageGuard = () => true,
  /** Names of deleted packages that can still be restored. */
  trashNames: { name: string }[] = [],
) {
  // Shared refusal, so every entry point says the same thing.
  function refuse(action: PackageAction) {
    showToast(`You don't have permission to ${ACTION_VERB[action]}. Ask admin.`);
  }

  // Appends "(by <agent name>)" to a log message when the action was
  // taken by an agent/reseller rather than the account owner, so admin
  // can tell at a glance whose work shows up in their activity feed.
  function withAttribution(message: string) {
    return actingAgentLabel ? `${message} (by ${actingAgentLabel})` : message;
  }

  function findPackage(id: string) {
    return packages.find((pkg) => pkg.id === id);
  }

  function derivePackageDisplayFields(input: PackageInput) {
    const validity = durationLabel(input.durationValue, input.durationUnit);
    const download = speedLabel(input.downloadMbps);
    const upload = speedLabel(input.uploadMbps);
    return { validity, download, upload };
  }

  /** A new package that ends by time only keeps no data amount: its data is unlimited. */
  const timeOnlyClean = <T extends PackageInput>(input: T): T => (input.limitBy === "days" ? { ...input, fupValue: null, slowAfterMbps: 0 } : input);

  function addPackage(input: PackageInput) {
    if (!canAct("create")) {
      refuse("create");
      return null;
    }
    // Only the owner may push packages, so this tells an agent from the owner.
    const byAgent = !canAct("push");
    const newPackage: Package = {
      id: `pkg-${Date.now()}`,
      customers: 0,
      agentId: currentAgentId,
      pushedToAgentIds: [],
      ...timeOnlyClean(input),
      name: freePackageName(input.name, [...packages, ...trashNames]),
      ...derivePackageDisplayFields(input),
      ...(byAgent ? { status: "Hidden" as const, pendingApproval: true } : {}),
    };

    setPackages((current) => [newPackage, ...current]);
    showToast(byAgent ? `Package "${newPackage.name}" created. It is sent to the owner to approve before you can sell it.` : `Package "${newPackage.name}" created.`);
    logActivity("Package", withAttribution(`Created package "${newPackage.name}".`));
    return newPackage;
  }

  function updatePackage(id: string, input: PackageInput) {
    const previous = packages.find((pkg) => pkg.id === id);
    if (!canAct("edit", previous)) {
      refuse("edit");
      return false;
    }
    const oldName = previous?.name;
    setPackages((current) =>
      current.map((pkg) =>
        pkg.id === id
          ? { ...pkg, ...input, ...derivePackageDisplayFields(input), ...formerNamesOf(pkg, input.name) }
          : pkg,
      ),
    );
    // Keep vouchers and batches pointing at the new package name/price so manage + report stay correct.
    if (oldName && (oldName !== input.name || previous.price !== input.price)) {
      setVouchers((current) => {
        const next = current.map((v) =>
          v.packageName === oldName ? { ...v, packageName: input.name } : v,
        );
        setVoucherBatches((batches) =>
          reconcileBatchesFromVouchers(
            batches.map((b) =>
              b.packageName === oldName
                ? { ...b, packageName: input.name, price: input.price }
                : b,
            ),
            next,
            [{ name: input.name, price: input.price }],
          ),
        );
        return next;
      });
    }
    showToast("Package updated.");
    logActivity("Package", withAttribution(`Updated package "${oldName ?? id}".`));
    return true;
  }

  function setPackageStatus(id: string, status: PackageStatus) {
    const target = packages.find((pkg) => pkg.id === id);
    if (!canAct("disableDelete", target)) {
      refuse("disableDelete");
      return false;
    }
    const byOwner = canAct("push");
    if (target?.pendingApproval && !byOwner) {
      showToast("This package is waiting for the owner's approval.");
      return false;
    }
    // The owner making a waiting package Active approves it.
    const approving = byOwner && !!target?.pendingApproval && status === "Active";
    setPackages((current) =>
      current.map((pkg) => (pkg.id === id ? { ...pkg, status, ...(approving ? { pendingApproval: false } : {}) } : pkg)),
    );
    showToast(approving ? `Package "${target!.name}" approved: it can now be sold.` : `Package marked as ${status}.`);
    logActivity("Package", withAttribution(`Marked package "${target?.name ?? id}" as ${status}.`));
    return true;
  }

  function deletePackage(id: string) {
    if (!canAct("disableDelete", packages.find((pkg) => pkg.id === id))) {
      refuse("disableDelete");
      return;
    }
    setPackages((current) => current.filter((pkg) => pkg.id !== id));
    showToast("Package deleted.");
    logActivity("Package", withAttribution("Deleted a package."));
  }

  function duplicatePackage(id: string) {
    const source = packages.find((pkg) => pkg.id === id);
    if (!source) return;
    if (!canAct("duplicate", source)) {
      refuse("duplicate");
      return;
    }

    const copy: Package = {
      ...timeOnlyClean(source),
      id: `pkg-${Date.now()}`,
      name: freePackageName(`${source.name} (Copy)`, [...packages, ...trashNames]),
      customers: 0,
      status: "Hidden",
      ...(!canAct("push") ? { pendingApproval: true } : {}),
      pushedToAgentIds: [],
      // The copy belongs to whoever made it — so an agent who duplicates a
      // package ends up owning their own version.
      agentId: currentAgentId,
    };

    setPackages((current) => [copy, ...current]);
    showToast(`Duplicated "${source.name}".`);
    logActivity("Package", withAttribution(`Duplicated package "${source.name}".`));
    return copy;
  }

  function pushPackageToAgents(packageId: string, agentIds: string[]) {
    if (!canAct("push")) {
      refuse("push");
      return;
    }
    const pkg = packages.find((p) => p.id === packageId);
    if (!pkg) return;
    setPackages((current) =>
      current.map((p) =>
        p.id === packageId
          ? { ...p, pushedToAgentIds: Array.from(new Set([...p.pushedToAgentIds, ...agentIds])) }
          : p,
      ),
    );
    showToast(`Pushed "${pkg.name}" to ${agentIds.length} agent${agentIds.length === 1 ? "" : "s"}.`);
    logActivity("Package", `Pushed package "${pkg.name}" to ${agentIds.length} agent(s).`);
  }

  function removePackagePush(packageId: string, agentId: string) {
    if (!canAct("push")) {
      refuse("push");
      return;
    }
    setPackages((current) =>
      current.map((p) =>
        p.id === packageId
          ? { ...p, pushedToAgentIds: p.pushedToAgentIds.filter((id) => id !== agentId) }
          : p,
      ),
    );
  }

  return {
    findPackage,
    derivePackageDisplayFields,
    addPackage,
    updatePackage,
    setPackageStatus,
    deletePackage,
    duplicatePackage,
    pushPackageToAgents,
    removePackagePush,
  };
}
