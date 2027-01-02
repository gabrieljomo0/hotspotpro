"use client";

// A link on a page that the business and its agents share. In an agent's dashboard it goes to the agent's own copy of the
// page; a page only the owner has is shown as plain text there.

import NextLink from "next/link";
import type { ComponentProps } from "react";

import { useAppHref } from "./portalView";

export default function AppLink({ href, children, ...rest }: ComponentProps<typeof NextLink>) {
  const map = useAppHref();
  const to = typeof href === "string" ? map(href) : href;
  if (to === null) return <span className={rest.className} style={rest.style}>{children}</span>;
  return <NextLink href={to} {...rest}>{children}</NextLink>;
}
