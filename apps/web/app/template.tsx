"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useAnimator } from "@astryxdesign/core/hooks";
import { VStack } from "@astryxdesign/core/Layout";

// The first page is server-rendered and shown as is; only later navigations ease in.
let navigated = false;

/** Page transition: each new page rises a little and fades in (Reduce Motion: a plain fade). */
export default function Template({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLElement | null>(null);
  const animator = useAnimator(ref);

  useEffect(() => {
    if (!navigated) {
      navigated = true;
      return;
    }
    animator.set({ opacity: 0, y: 14 });
    void animator.animate({ opacity: 1, y: 0 });
  }, [animator]);

  return <VStack ref={ref}>{children}</VStack>;
}
