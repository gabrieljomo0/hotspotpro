export function duration(seconds: number) {
  if (!seconds) return "0 min";
  const total = Math.round(seconds / 60);
  if (total < 1) return "under 1 min";
  const d = Math.floor(total / 1440), h = Math.floor((total % 1440) / 60), m = total % 60;
  return [d && `${d} d`, h && `${h} h`, m && `${m} min`].filter(Boolean).join(" ");
}
