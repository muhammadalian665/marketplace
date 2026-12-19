"use client";

import { useState, type FormEvent } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@astryxdesign/core/Button";
import { HStack } from "@astryxdesign/core/Layout";
import { Selector } from "@astryxdesign/core/Selector";
import { TextInput } from "@astryxdesign/core/TextInput";
import type { ReferenceItem } from "@/lib/api";

type Ref = { styles: ReferenceItem[]; genres: ReferenceItem[]; ageGroups: ReferenceItem[] };

const AVAILABILITY = [
  { value: "AVAILABLE", label: "Available" },
  { value: "LIMITED", label: "Limited availability" },
  { value: "NOT_TAKING_WORK", label: "Not taking work" },
];

/** Keyword, style, genre and age filters (and availability for illustrators); they live in the URL so results are shareable. */
export function ProjectFilters({ reference, withAvailability = false, searchLabel = "Search projects" }: { reference: Ref; withAvailability?: boolean; searchLabel?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const [keywords, setKeywords] = useState(params.get("q") ?? "");

  function search(e: FormEvent) {
    e.preventDefault();
    set("q", keywords.trim() || null);
  }

  function set(key: "styleId" | "genreId" | "ageGroupId" | "availability" | "q", value: string | null) {
    const next = new URLSearchParams(params);
    next.delete("cursor");
    if (value) next.set(key, value);
    else next.delete(key);
    router.push(`${pathname}${next.size ? `?${next}` : ""}`);
  }

  const opts = (items: ReferenceItem[]) => items.map((i) => ({ value: i.id, label: i.name }));
  const any = ["styleId", "genreId", "ageGroupId", "availability", "q"].some((k) => params.get(k));
  return (
    <HStack gap={3} wrap="wrap" vAlign="end">
      <form onSubmit={search} role="search">
        <TextInput label={searchLabel} value={keywords} onChange={setKeywords} placeholder="Keywords, then Enter" startIcon="search" width={260} />
      </form>
      <Selector label="Style" options={opts(reference.styles)} value={params.get("styleId")} onChange={(v) => set("styleId", v)} placeholder="Any style" hasClear width={220} />
      <Selector label="Genre" options={opts(reference.genres)} value={params.get("genreId")} onChange={(v) => set("genreId", v)} placeholder="Any genre" hasClear width={220} />
      <Selector label="Age group" options={opts(reference.ageGroups)} value={params.get("ageGroupId")} onChange={(v) => set("ageGroupId", v)} placeholder="Any age" hasClear width={220} />
      {withAvailability && (
        <Selector label="Availability" options={AVAILABILITY} value={params.get("availability")} onChange={(v) => set("availability", v)} placeholder="Any" hasClear width={220} />
      )}
      {any && <Button label="Clear filters" variant="ghost" onClick={() => { setKeywords(""); router.push(pathname); }} />}
    </HStack>
  );
}
