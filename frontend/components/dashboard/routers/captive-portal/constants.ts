import type { CaptivePortalTemplate } from "@/components/dashboard/shared/types";
import { PORTAL_THEMES } from "@/lib/portalThemes";

// Every captive portal template (design tokens live in lib/portalThemes.ts, shared with the real
// customer portal). "Classic" is the default.
export const TEMPLATES: Array<{
  key: CaptivePortalTemplate;
  description: string;
  tag: string;
  isNew?: boolean;
}> = PORTAL_THEMES.map((t) => ({ key: t.key as CaptivePortalTemplate, description: t.description, tag: t.tag, isNew: t.isNew }));

export const FONTS = ["Work Sans", "Inter", "Poppins", "Roboto", "Nunito", "Lato"];
export const LANGUAGES = ["English", "French", "Swahili", "Twi", "Hausa"];
