import type { PackageInput, SavedPackageTemplate } from "../shared/types";
import { DEFAULT_FORM } from "./PackageForm";

/** How the package ends; templates are grouped by this. */
export type TemplateScenario = "time" | "time-data" | "data" | "hours" | "trial" | "saved";

export type PackageTemplate = {
  key: string;
  name: string;
  scenario: TemplateScenario;
  badge?: string;
  description: string;
  input: PackageInput;
  /** Set for templates someone saved from Create Package. */
  saved?: SavedPackageTemplate;
};

export const SCENARIOS: { key: TemplateScenario; title: string; note: string }[] = [
  { key: "time", title: "By time", note: "Unlimited data until the time runs out." },
  { key: "time-data", title: "Time + data cap", note: "Ends when the days or the data run out, whichever is first." },
  { key: "data", title: "Data only", note: "No time limit. Ends when the data is used up." },
  { key: "hours", title: "Hours", note: "Short access by the hour." },
  { key: "trial", title: "Free trial", note: "Free, short, one device. Makes up to 5 vouchers in total." },
];

// Every template starts from the form's own defaults (Hotspot and PPPoE on, one device, 5 Mbps here).
function make(name: string, price: string, extra: Partial<PackageInput>): PackageInput {
  return {
    ...DEFAULT_FORM,
    name,
    price,
    uploadMbps: 5,
    downloadMbps: 5,
    devices: 1,
    deviceMode: "first",
    ...extra,
  };
}

export const PACKAGE_TEMPLATES: PackageTemplate[] = [
  {
    key: "daily-10",
    name: "Daily",
    scenario: "time",
    badge: "Popular",
    description: "10 for 1 day, 5 Mbps, one device.",
    input: make("Daily", "10", { durationValue: 1, durationUnit: "Days", limitBy: "days" }),
  },
  {
    key: "3-days-20",
    name: "3 Days",
    scenario: "time",
    description: "20 for 3 days, 5 Mbps, one device.",
    input: make("3 Days", "20", { durationValue: 3, durationUnit: "Days", limitBy: "days" }),
  },
  {
    key: "daily-3gb-10",
    name: "Daily 3GB",
    scenario: "time-data",
    description: "10 for 1 day with a 3 GB cap.",
    input: make("Daily 3GB", "10", { durationValue: 1, durationUnit: "Days", limitBy: "both", fupValue: 3, fupUnit: "GB" }),
  },
  {
    key: "3-days-6gb-20",
    name: "3 Days 6GB",
    scenario: "time-data",
    description: "20 for 3 days with a 6 GB cap.",
    input: make("3 Days 6GB", "20", { durationValue: 3, durationUnit: "Days", limitBy: "both", fupValue: 6, fupUnit: "GB" }),
  },
  {
    key: "3gb-10",
    name: "3GB Bundle",
    scenario: "data",
    description: "10 for 3 GB, no time limit.",
    input: make("3GB Bundle", "10", { limitBy: "data", fupValue: 3, fupUnit: "GB" }),
  },
  {
    key: "6gb-20",
    name: "6GB Bundle",
    scenario: "data",
    description: "20 for 6 GB, no time limit.",
    input: make("6GB Bundle", "20", { limitBy: "data", fupValue: 6, fupUnit: "GB" }),
  },
  {
    key: "12-hours-5",
    name: "12 Hours",
    scenario: "hours",
    description: "5 for 12 hours, 5 Mbps, one device.",
    input: make("12 Hours", "5", { durationValue: 12, durationUnit: "Hours", limitBy: "days" }),
  },
  {
    key: "free-trial",
    name: "Free Trial",
    scenario: "trial",
    description: "Free for 30 minutes, 2 Mbps, one device.",
    input: make("Free Trial", "0", { durationValue: 30, durationUnit: "Minutes", limitBy: "days", uploadMbps: 2, downloadMbps: 2, freeTrial: true }),
  },
];

/** A saved template shown in the same list as the built-in ones. */
export function fromSaved(saved: SavedPackageTemplate): PackageTemplate {
  return { key: saved.id, name: saved.name, scenario: "saved", description: "", input: saved.input, saved };
}

/** The template's settings for the Create Package form, looked up by key (built-in or saved). */
export function templateInput(key: string | null, saved: SavedPackageTemplate[]): PackageInput | undefined {
  if (!key) return undefined;
  return PACKAGE_TEMPLATES.find((t) => t.key === key)?.input ?? saved.find((t) => t.id === key)?.input;
}

/** One-line summary: price · time / data · speed · devices. */
export function templateSummary(input: PackageInput): string[] {
  const parts: string[] = [];
  const limitBy = input.limitBy ?? "days";
  if (limitBy !== "data") parts.push(`${input.durationValue} ${input.durationValue === 1 ? input.durationUnit.replace(/s$/, "") : input.durationUnit}`);
  if (limitBy !== "days" && input.fupValue) parts.push(`${input.fupValue} ${input.fupUnit}`);
  parts.push(input.downloadMbps > 0 ? (input.downloadMbps === input.uploadMbps ? `${input.downloadMbps} Mbps` : `${input.downloadMbps}/${input.uploadMbps} Mbps`) : "No speed limit");
  parts.push(input.devices > 1 ? `${input.devices} devices` : "1 device");
  return parts;
}
