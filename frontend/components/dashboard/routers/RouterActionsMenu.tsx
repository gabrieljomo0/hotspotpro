"use client";

import { useRouterLocks } from "@/components/dashboard/shared/useAccess";
import Link from "next/link";
import { CalendarClock, Eye, Power, Monitor, RefreshCcw, Pencil, Trash2, Bell, KeyRound, FolderSync, Clock3, PauseCircle, PlayCircle, PlugZap, Unplug } from "lucide-react";

import { openEditRouter, openReprovisionScript } from "../shared/editEvents";
import { DropdownMenuPortal } from "../shared/DropdownMenuPortal";
import { useDashboard } from "../context/DashboardContext";
import type { RouterInfo } from "../data/dashboard-data";

/**
 * Single source of truth for the router row-actions menu.
 * Used by both the Routers list page and the Network Status card so the
 * two surfaces never drift apart again.
 */
export function RouterActionsMenu({
  router,
  anchorRect,
  onClose,
}: {
  router: RouterInfo;
  anchorRect: DOMRect | null;
  onClose: () => void;
}) {
  const {
    startRouterTask,
    requestConfirmAction,
    toggleRemoteAccess,
  } = useDashboard();

  const isCut = router.status === "Offline" || !!router.disconnected;
  const detailHref = `/dashboards/configuration/routers/${encodeURIComponent(router.ip)}`;
  const itemClass =
    "flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm text-ink-2 hover:bg-soft";
  const linkClass =
    "flex w-full items-center gap-2.5 px-4 py-2.5 text-sm text-ink-2 hover:bg-soft";

  const unpaid = useRouterLocks()(router.ip);

  function run(action: () => void) {
    action();
    onClose();
  }

  function handleRemoteWinbox() {
    toggleRemoteAccess(router.ip, true);
    onClose();
  }

  function handleEditIdentity() {
    onClose();
    openEditRouter(router.ip, "identity");
  }

  const remove = (
    <button
      type="button"
      className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm font-semibold text-red-600 hover:bg-red-50"
      onClick={() => {
        requestConfirmAction({
          type: "remove-router",
          routerIp: router.ip,
          routerName: router.name,
        });
        onClose();
      }}
    >
      <Trash2 size={14} /> Delete
    </button>
  );

  // Not paid: nothing can be done on it except paying for it or removing it.
  if (unpaid) {
    return (
      <DropdownMenuPortal anchorRect={anchorRect} onClose={onClose} width={220}>
        <Link href={detailHref} className={linkClass} onClick={onClose}>
          <CalendarClock size={14} className="text-ink" /> Pay for this router
        </Link>
        {remove}
      </DropdownMenuPortal>
    );
  }

  return (
    <DropdownMenuPortal anchorRect={anchorRect} onClose={onClose} width={220}>
      <Link href={detailHref} className={linkClass} onClick={onClose}>
        <Eye size={14} className="text-ink" /> View
      </Link>


      <button
        type="button"
        className={itemClass}
        onClick={() => run(() => startRouterTask("reboot", router.ip))}
      >
        <Power size={14} className="text-ink" /> Reboot
      </button>

      <button type="button" className={itemClass} onClick={handleRemoteWinbox}>
        <Monitor size={14} className="text-ink" />{" "}
        {router.remoteAccessEnabled ? "Prepare remote WinBox" : "Enable remote WinBox"}
      </button>

      {/* One Reprovision: runs on the router if it is checking in, otherwise shows the paste script. */}
      <button
        type="button"
        data-testid="reprovision-router"
        className={itemClass}
        onClick={() => {
          onClose();
          openReprovisionScript(router.ip);
        }}
      >
        <RefreshCcw size={14} className="text-ink" /> Reprovision
      </button>

      <button type="button" data-testid="router-edit-identity" className={itemClass} onClick={handleEditIdentity}>
        <Pencil size={14} className="text-ink" /> Edit Identity
      </button>

      <div className="my-2 border-t border-line-soft" />

      <Link href={`${detailHref}?action=notifications`} className={linkClass} onClick={onClose}>
        <Bell size={14} className="text-ink" /> Notification Contacts
      </Link>

      <button
        type="button"
        className={itemClass}
        onClick={() => run(() => startRouterTask("winbox", router.ip))}
      >
        <KeyRound size={14} className="text-ink" /> Refresh WinBox
      </button>

      <button
        type="button"
        className={itemClass}
        onClick={() => run(() => startRouterTask("sync-files", router.ip))}
      >
        <FolderSync size={14} className="text-ink" /> Sync hotspot files
      </button>

      <button
        type="button"
        className={itemClass}
        onClick={() => run(() => startRouterTask("sync-time", router.ip))}
      >
        <Clock3 size={14} className="text-ink" /> Sync Router Time
      </button>

      <div className="my-2 border-t border-line-soft" />

      {remove}

      <div className="my-2 border-t border-line-soft" />

      <button
        type="button"
        className={itemClass}
        onClick={() => run(() => startRouterTask(router.paused ? "resume" : "pause", router.ip))}
      >
        {router.paused ? (
          <>
            <PlayCircle size={14} className="text-ink" /> Resume Connection
          </>
        ) : (
          <>
            <PauseCircle size={14} className="text-ink" /> Pause Connection
          </>
        )}
      </button>

      {/* Disconnect cuts the internet of the whole router; Reconnect restores it. */}
      <button
        type="button"
        data-testid="router-disconnect-toggle"
        className={isCut ? itemClass : "flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm font-semibold text-red-600 hover:bg-red-50"}
        onClick={() => run(() => startRouterTask(isCut ? "reconnect" : "disconnect", router.ip))}
      >
        {isCut ? (
          <>
            <PlugZap size={14} className="text-ink" /> Reconnect
          </>
        ) : (
          <>
            <Unplug size={14} /> Disconnect
          </>
        )}
      </button>
    </DropdownMenuPortal>
  );
}
