export function hashString(value: string) {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) % 1000;
  }
  return hash;
}

export function minutesToLabel(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export type TimelineSegment = {
  startMinute: number;
  endMinute: number;
  status: "Online" | "Offline";
  widthPct: number;
  startLabel: string;
  endLabel: string;
  durationLabel: string;
  dataMb: number;
};
