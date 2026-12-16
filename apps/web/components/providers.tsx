"use client";

import NextLink from "next/link";
import { LinkProvider } from "@astryxdesign/core/Link";
import type { ReactNode } from "react";

/** Astryx links and link-buttons route through Next.js client navigation. */
export function Providers({ children }: { children: ReactNode }) {
  return <LinkProvider component={NextLink}>{children}</LinkProvider>;
}
