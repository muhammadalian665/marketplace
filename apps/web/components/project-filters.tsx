"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@astryxdesign/core/Button";
import { HStack } from "@astryxdesign/core/Layout";
import { Selector } from "@astryxdesign/core/Selector";
import type { ReferenceItem } from "@/lib/api";

type Ref = { styles: ReferenceItem[]; genres: ReferenceItem[]; ageGroups: ReferenceItem[] };

/** Style, genre and age filters for project discovery; they live in the URL so results are shareable. */
export function ProjectFilters({ reference }: { reference: Ref }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  function set(key: "styleId" | "genreId" | "ageGroupId", value: string | null) {
    const next = new URLSearchParams(params);
    next.delete("cursor");
    if (value) next.set(key, value);
    else next.delete(key);
    router.push(`${pathname}${next.size ? `?${next}` : ""}`);
  }

  const opts = (items: ReferenceItem[]) => items.map((i) => ({ value: i.id, label: i.name }));
  const any = params.get("styleId") || params.get("genreId") || params.get("ageGroupId");
  return (
    <HStack gap={3} wrap="wrap" vAlign="end">
      <Selector label="Style" options={opts(reference.styles)} value={params.get("styleId")} onChange={(v) => set("styleId", v)} placeholder="Any style" hasClear width={220} />
      <Selector label="Genre" options={opts(reference.genres)} value={params.get("genreId")} onChange={(v) => set("genreId", v)} placeholder="Any genre" hasClear width={220} />
      <Selector label="Age group" options={opts(reference.ageGroups)} value={params.get("ageGroupId")} onChange={(v) => set("ageGroupId", v)} placeholder="Any age" hasClear width={220} />
      {any && <Button label="Clear filters" variant="ghost" onClick={() => router.push(pathname)} />}
    </HStack>
  );
}
