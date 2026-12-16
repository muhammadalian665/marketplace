import type { Metadata } from "next";
import { Suspense } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Grid } from "@astryxdesign/core/Grid";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Heading, Text } from "@astryxdesign/core/Text";
import type { ProjectTeaser, ReferenceItem } from "@/lib/api";
import { serverGet } from "@/lib/server-api";
import { ProjectFilters } from "@/components/project-filters";
import { AppIcon } from "@/components/app-icon";
import { Reveal } from "@/components/motion";
import { ProjectCard } from "@/components/project-card";

export const metadata: Metadata = {
  title: "Find picture-book projects",
  description: "Children's book projects looking for an illustrator: style, age group, budget and delivery date.",
};

type Search = { styleId?: string; genreId?: string; ageGroupId?: string; cursor?: string };
const UUID = /^[0-9a-f-]{36}$/i;

/** Public project discovery, server-rendered for search engines (FR-PROJ-04, ADR-003). */
export default async function ProjectsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const q = new URLSearchParams({ limit: "24" });
  for (const k of ["styleId", "genreId", "ageGroupId"] as const) if (sp[k] && UUID.test(sp[k]!)) q.set(k, sp[k]!);
  if (sp.cursor) q.set("cursor", sp.cursor);

  const [list, styles, genres, ageGroups] = await Promise.all([
    // Not cached: a project an author just published should appear straight away.
    serverGet<{ items: ProjectTeaser[]; nextCursor: string | null }>(`/projects?${q}`, 0),
    serverGet<{ items: ReferenceItem[] }>("/reference/styles", 300),
    serverGet<{ items: ReferenceItem[] }>("/reference/genres", 300),
    serverGet<{ items: ReferenceItem[] }>("/reference/age-groups", 300),
  ]);
  const reference = { styles: styles?.items ?? [], genres: genres?.items ?? [], ageGroups: ageGroups?.items ?? [] };
  const names = new Map([...reference.styles, ...reference.genres, ...reference.ageGroups].map((i) => [i.id, i.name]));
  const items = list?.items ?? [];
  const more = list?.nextCursor ? `?${new URLSearchParams({ ...Object.fromEntries(q), cursor: list.nextCursor })}` : null;

  return (
    <VStack gap={8} paddingBlock={4}>
      <VStack gap={2}>
        <Text type="label" color="accent">Find projects</Text>
        <Heading level={1} type="display-2">Stories looking for pictures</Heading>
        <Text type="large" color="secondary">Authors are looking for an illustrator. Find a book that fits your style.</Text>
      </VStack>

      <Suspense>
        <ProjectFilters reference={reference} />
      </Suspense>

      {items.length === 0 ? (
        <Card variant="yellow" padding={8}>
          <VStack gap={2}>
            <Heading level={2}>No projects match yet</Heading>
            <Text>Try another style or age group, or come back soon: new books are published every week.</Text>
          </VStack>
        </Card>
      ) : (
        <Grid columns={{ minWidth: 280, max: 3 }} gap={6}>
          {items.map((p, i) => (
            <Reveal key={p.id} delay={(i % 3) * 90}>
              <ProjectCard p={p} names={names} />
            </Reveal>
          ))}
        </Grid>
      )}

      {more && (
        <HStack hAlign="center">
          <Button label="More projects" variant="secondary" href={`/projects${more}`} icon={<AppIcon name="arrowRight" />} />
        </HStack>
      )}
    </VStack>
  );
}
