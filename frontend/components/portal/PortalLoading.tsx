import { Loader2 } from "lucide-react";

/** Shown only while the login page's settings are on their way: no theme of its own, so none flashes. */
export function PortalLoading() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-white" data-testid="portal-loading">
      <Loader2 className="h-9 w-9 animate-spin text-[#a3a3a3]" />
    </div>
  );
}
