import type { Metadata } from "next";
import { Suspense } from "react";
import { cookies } from "next/headers";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Grid } from "@astryxdesign/core/Grid";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { Heading, Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { formatMoney, type ProjectTeaser, type ReferenceItem } from "@/lib/api";
import { serverGet } from "@/lib/server-api";
import { ProjectFilters } from "@/components/project-filters";
import { BookCover } from "@/components/book-cover";
import { AppIcon } from "@/components/app-icon";
import { Lift, Reveal } from "@/components/motion";
import { formatDate } from "@/lib/project-labels";

export const metadata: Metadata = {
  title: "Find picture-book projects",
  description: "Children's book projects looking for an illustrator: style, age group, budget and delivery date.",
};

type Search = { styleId?: string; genreId?: string; ageGroupId?: string; q?: string; currency?: string; budgetUpTo?: string; cursor?: string };
const UUID = /^[0-9a-f-]{36}$/i;

/** Public project discovery, server-rendered for search engines (FR-PROJ-04, ADR-003). */
export default async function ProjectsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const q = new URLSearchParams({ limit: "24" });
  for (const k of ["styleId", "genreId", "ageGroupId"] as const) if (sp[k] && UUID.test(sp[k]!)) q.set(k, sp[k]!);
  if (sp.q?.trim()) q.set("q", sp.q.trim().slice(0, 100));
  if (sp.currency && /^[A-Z]{3}$/.test(sp.currency)) q.set("currency", sp.currency);
  if (sp.budgetUpTo && /^\d{1,9}$/.test(sp.budgetUpTo)) q.set("budgetUpTo", String(Number(sp.budgetUpTo) * 100));
  const seed = (await cookies()).get("search_seed")?.value;
  if (seed) q.set("seed", seed);
  if (sp.cursor) q.set("cursor", sp.cursor);

  const [list, styles, genres, ageGroups] = await Promise.all([
    // Not cached: a project an author just published should appear straight away.
    serverGet<{ items: ProjectTeaser[]; nextCursor: string | null; fx: { date: string } | null }>(`/projects?${q}`, 0),
    serverGet<{ items: ReferenceItem[] }>("/reference/styles", 300),
    serverGet<{ items: ReferenceItem[] }>("/reference/genres", 300),
    serverGet<{ items: ReferenceItem[] }>("/reference/age-groups", 300),
  ]);
  const reference = { styles: styles?.items ?? [], genres: genres?.items ?? [], ageGroups: ageGroups?.items ?? [] };
  const names = new Map([...reference.styles, ...reference.genres, ...reference.ageGroups].map((i) => [i.id, i.name]));
  const items = list?.items ?? [];
  const pageQuery = new URLSearchParams(Object.entries(sp).filter(([k, v]) => k !== "cursor" && typeof v === "string") as [string, string][]);
  const more = list?.nextCursor ? `?${new URLSearchParams({ ...Object.fromEntries(pageQuery), cursor: list.nextCursor })}` : null;
  const fxNote = q.get("currency")
    ? list?.fx
      ? `Prices in other currencies are converted approximately, using rates from ${list.fx.date}.`
      : `Exchange rates are unavailable right now, so only ${q.get("currency")} prices are compared.`
    : null;

  return (
    <VStack gap={8}>
      <VStack gap={2}>
        <HStack gap={3} vAlign="center">
          <AppIcon name="compass" size="lg" color="accent" />
          <Text type="label" color="secondary">Find projects</Text>
        </HStack>
        <Heading level={1} type="display-2">Stories looking for pictures</Heading>
        <Text type="large" color="secondary">
          Authors are searching for an illustrator. Find a book that fits your style.
        </Text>
      </VStack>

      <Suspense>
        <ProjectFilters reference={reference} money={{ key: "budgetUpTo", label: "Budget up to" }} />
      </Suspense>
      {fxNote && <Text type="supporting" color="secondary">{fxNote}</Text>}

      {items.length === 0 ? (
        <Card variant="yellow" padding={8}>
          <VStack gap={2}>
            <Heading level={2}>No projects match yet</Heading>
            <Text>Try another style or age group, or come back soon: new books are published every week.</Text>
          </VStack>
        </Card>
      ) : (
        <Grid columns={{ minWidth: 260, max: 4 }} gap={8}>
          {items.map((p, i) => (
            <Reveal key={p.id} delay={(i % 4) * 90}>
              <Lift tilt={i % 2 ? 1.4 : -1.4}>
                <VStack gap={3}>
                  <BookCover id={p.id} title={p.title} genre={names.get(p.genreId) ?? ""} />
                  <VStack gap={1}>
                    <Link href={`/projects/${p.id}`} type="large" weight="bold" color="inherit">{p.title}</Link>
                    <Text type="supporting">by {p.authorName} · {names.get(p.genreId) ?? ""}</Text>
                  </VStack>
                  <Text maxLines={3}>{p.publicSummary}</Text>
                  <HStack gap={2} wrap="wrap">
                    {p.styleIds.slice(0, 2).map((s) => <Token key={s} label={names.get(s) ?? "Style"} size="sm" />)}
                    <Token label={names.get(p.ageGroupId) ?? "Age"} size="sm" color="yellow" />
                  </HStack>
                  <VStack gap={1}>
                    <HStack gap={2} vAlign="center">
                      <AppIcon name="wallet" size="sm" color="secondary" />
                      <Text weight="bold">{formatMoney(p.budgetMin)} to {formatMoney(p.budgetMax)}</Text>
                    </HStack>
                    <HStack gap={4} vAlign="center" wrap="wrap">
                      <HStack gap={1} vAlign="center">
                        <AppIcon name="bookOpen" size="sm" color="secondary" />
                        <Text type="supporting">{p.pageCount} pages</Text>
                      </HStack>
                      <HStack gap={1} vAlign="center">
                        <AppIcon name="calendar" size="sm" color="secondary" />
                        <Text type="supporting">by {formatDate(p.deadline)}</Text>
                      </HStack>
                    </HStack>
                  </VStack>
                </VStack>
              </Lift>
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
