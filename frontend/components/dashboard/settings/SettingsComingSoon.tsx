export function SettingsComingSoon({ tabLabel }: { tabLabel: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-10 text-center shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
      <p className="text-lg font-bold text-ink">{tabLabel} settings</p>
      <p className="mt-2 text-sm text-muted">
        This section is coming soon. General Settings is fully configurable
        today.
      </p>
    </div>
  );
}
