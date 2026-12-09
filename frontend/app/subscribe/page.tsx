import type { Metadata } from "next";

import { Subscribe } from "./Subscribe";

export const metadata: Metadata = { title: "Subscribe" };

export default function SubscribePage() {
  return <Subscribe />;
}
