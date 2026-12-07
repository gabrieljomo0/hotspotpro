// Maps a live-user status string to its badge color classes.

export function statusClass(status: string) {
 if (status === "Online") {
  return "bg-tint text-ink ";
 }

 if (status === "Idle") {
  return "bg-soft text-ink-2 dark:text-ink-2";
 }

 if (status === "Expiring Soon") {
  return "bg-tint text-ink ";
 }

 if (status === "Blocked") {
  return "bg-tint text-ink ";
 }

 return "bg-soft text-muted ";
}

/* -------------------------------------------------------------------------- */
/*                 SIDEBAR                  */
/* -------------------------------------------------------------------------- */

