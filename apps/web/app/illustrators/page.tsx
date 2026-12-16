import type { CSSProperties } from "react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { AspectRatio } from "@astryxdesign/core/AspectRatio";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { ClickableCard } from "@astryxdesign/core/ClickableCard";
import { Grid } from "@astryxdesign/core/Grid";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { Heading, Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { formatMoney, type PublicIllustrator, type ReferenceItem } from "@/lib/api";
import { serverGet } from "@/lib/server-api";
import { AppIcon } from "@/components/app-icon";
import { Reveal } from "@/components/motion";
import { ProjectFilters } from "@/components/project-filters";

export const metadata: Metadata = {
  title: "Explore children's book illustrators",
  description: "Approved picture-book illustrators: real portfolios, styles, prices and availability.",
};

type Search = { styleId?: string; genreId?: string; ageGroupId?: string; cursor?: string };
const UUID = /^[0-9a-f-]{36}$/i;
const imgFill: CSSProperties = { width: "100%", height: "100%", objectFit: "cover", display: "block" };

const AVAILABILITY: Record<string, { label: string; color: "green" | "yellow" | "gray" }> = {
  AVAILABLE: { label: "Available", color: "green" },
  LIMITED: { label: "Limited", color: "yellow" },
  NOT_TAKING_WORK: { label: "Not taking work", color: "gray" },
};

/** A card per illustrator: a mosaic of four pieces, then who they are and what they charge. */
function IllustratorCard({ i }: { i: PublicIllustrator }) {
  const pieces = i.portfolio.slice(0, 4);
  const country = i.country ? new Intl.DisplayNames(["en-GB"], { type: "region" }).of(i.country) : null;
  const status = AVAILABILITY[i.availability] ?? AVAILABILITY.AVAILABLE!;
  return (
    <ClickableCard href={`/illustrators/${i.id}`} label={`${i.displayName}, illustrator`} padding={3} height="100%">
      <VStack gap={4}>
        <Grid columns={2} gap={2}>
          {pieces.map((p) => (
            <AspectRatio key={p.id} ratio={1}>
              <img src={p.thumb} alt="" loading="lazy" style={imgFill} />
            </AspectRatio>
          ))}
        </Grid>
        <VStack gap={3} paddingInline={2} paddingBlockEnd={2}>
          <HStack gap={2} vAlign="center">
            <StackItem size="fill">
              <VStack gap={0}>
                <Heading level={3}>{i.displayName}</Heading>
                {country && <Text type="supporting">{country}</Text>}
              </VStack>
            </StackItem>
            <Token label={status.label} size="sm" color={status.color} />
          </HStack>
          <HStack gap={2} wrap="wrap">
            {i.styles.slice(0, 3).map((s) => <Token key={s.slug} label={s.name} size="sm" />)}
          </HStack>
          {i.priceMin32 && (
            <HStack gap={1} vAlign="center">
              <AppIcon name="wallet" size="sm" color="accent" />
              <Text type="supporting">From <Text weight="semibold">{formatMoney(i.priceMin32)}</Text> for a 32-page book</Text>
            </HStack>
          )}
        </VStack>
      </VStack>
    </ClickableCard>
  );
}

/** Public illustrator discovery (FR-DISC-01), server-rendered for search engines (ADR-003). */
export default async function IllustratorsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const q = new URLSearchParams({ limit: "24" });
  for (const k of ["styleId", "genreId", "ageGroupId"] as const) if (sp[k] && UUID.test(sp[k]!)) q.set(k, sp[k]!);
  if (sp.cursor) q.set("cursor", sp.cursor);

  const [list, styles, genres, ageGroups] = await Promise.all([
    serverGet<{ items: PublicIllustrator[]; nextCursor: string | null }>(`/illustrators?${q}`, 0),
    serverGet<{ items: ReferenceItem[] }>("/reference/styles", 300),
    serverGet<{ items: ReferenceItem[] }>("/reference/genres", 300),
    serverGet<{ items: ReferenceItem[] }>("/reference/age-groups", 300),
  ]);
  const reference = { styles: styles?.items ?? [], genres: genres?.items ?? [], ageGroups: ageGroups?.items ?? [] };
  const items = list?.items ?? [];
  const more = list?.nextCursor ? `?${new URLSearchParams({ ...Object.fromEntries(q), cursor: list.nextCursor })}` : null;

  return (
    <VStack gap={8} paddingBlock={4}>
      <VStack gap={2}>
        <Text type="label" color="accent">Explore illustrators</Text>
        <Heading level={1} type="display-2">The hands behind the pictures</Heading>
        <Text type="large" color="secondary">Every illustrator here has been reviewed. Filter by the style your story needs.</Text>
      </VStack>

      <Suspense>
        <ProjectFilters reference={reference} />
      </Suspense>

      {items.length === 0 ? (
        <Card padding={8}>
          <VStack gap={2}>
            <Heading level={2}>No illustrators match yet</Heading>
            <Text color="secondary">Try another style or age group.</Text>
          </VStack>
        </Card>
      ) : (
        <Grid columns={{ minWidth: 280, max: 3 }} gap={6}>
          {items.map((i, n) => (
            <Reveal key={i.id} delay={(n % 3) * 90}>
              <IllustratorCard i={i} />
            </Reveal>
          ))}
        </Grid>
      )}

      {more && (
        <HStack hAlign="center">
          <Button label="More illustrators" variant="secondary" href={`/illustrators${more}`} endContent={<AppIcon name="arrowRight" size="sm" />} />
        </HStack>
      )}
    </VStack>
  );
}
