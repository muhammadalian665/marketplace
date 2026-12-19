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
import { formatMoney, type MoneyJson, type ReferenceItem } from "@/lib/api";
import { serverGet } from "@/lib/server-api";
import { ProjectFilters } from "@/components/project-filters";
import { AppIcon } from "@/components/app-icon";
import { Lift, Reveal } from "@/components/motion";

export const metadata: Metadata = {
  title: "Find a children's book illustrator",
  description: "Approved picture-book illustrators by style, genre, age group and availability.",
};

interface IllustratorCard {
  id: string;
  displayName: string;
  bio: string | null;
  styles: { slug: string; name: string }[];
  priceMin32: MoneyJson | null;
  priceMax32: MoneyJson | null;
  availability: "AVAILABLE" | "LIMITED" | "NOT_TAKING_WORK";
  portfolio: { id: string; caption: string | null; thumb: string }[];
}

const AVAILABILITY = {
  AVAILABLE: { label: "Available", color: "green" },
  LIMITED: { label: "Limited availability", color: "yellow" },
  NOT_TAKING_WORK: { label: "Not taking work", color: "gray" },
} as const;

type Search = { styleId?: string; genreId?: string; ageGroupId?: string; availability?: string; q?: string; currency?: string; priceUpTo?: string; cursor?: string };
const UUID = /^[0-9a-f-]{36}$/i;

/** FR-DISC-01: public search of approved, visible illustrators; server-rendered for sharing and SEO. */
export default async function IllustratorsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const q = new URLSearchParams();
  for (const k of ["styleId", "genreId", "ageGroupId"] as const) if (sp[k] && UUID.test(sp[k]!)) q.set(k, sp[k]!);
  if (sp.availability && sp.availability in AVAILABILITY) q.set("availability", sp.availability);
  if (sp.q?.trim()) q.set("q", sp.q.trim().slice(0, 100));
  if (sp.currency && /^[A-Z]{3}$/.test(sp.currency)) q.set("currency", sp.currency);
  if (sp.priceUpTo && /^\d{1,9}$/.test(sp.priceUpTo)) q.set("priceUpTo", String(Number(sp.priceUpTo) * 100));
  const seed = (await cookies()).get("search_seed")?.value;
  if (seed) q.set("seed", seed);
  if (sp.cursor) q.set("cursor", sp.cursor);
  const [list, styles, genres, ageGroups] = await Promise.all([
    serverGet<{ items: IllustratorCard[]; nextCursor: string | null; fx: { date: string } | null }>(`/illustrators?${q}`, 0),
    serverGet<{ items: ReferenceItem[] }>("/reference/styles", 300),
    serverGet<{ items: ReferenceItem[] }>("/reference/genres", 300),
    serverGet<{ items: ReferenceItem[] }>("/reference/age-groups", 300),
  ]);
  const reference = { styles: styles?.items ?? [], genres: genres?.items ?? [], ageGroups: ageGroups?.items ?? [] };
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
          <AppIcon name="palette" size="lg" color="accent" />
          <Text type="label" color="secondary">Find illustrators</Text>
        </HStack>
        <Heading level={1} type="display-2">Artists ready for your story</Heading>
        <Text type="large" color="secondary">Every illustrator here has been reviewed. Browse their work and invite the one who fits.</Text>
      </VStack>

      <Suspense>
        <ProjectFilters reference={reference} money={{ key: "priceUpTo", label: "32-page price up to" }} withAvailability searchLabel="Search illustrators" />
      </Suspense>
      {fxNote && <Text type="supporting" color="secondary">{fxNote}</Text>}

      {items.length === 0 ? (
        <Card variant="yellow" padding={8}>
          <VStack gap={2}>
            <Heading level={2}>No illustrators match yet</Heading>
            <Text>Try fewer filters or different keywords.</Text>
          </VStack>
        </Card>
      ) : (
        <Grid columns={{ minWidth: 260, max: 4 }} gap={8}>
          {items.map((p, i) => {
            const a = AVAILABILITY[p.availability] ?? AVAILABILITY.AVAILABLE;
            const cover = p.portfolio[0];
            return (
              <Reveal key={p.id} delay={(i % 4) * 90}>
                <Lift tilt={i % 2 ? 1.4 : -1.4}>
                  <Card padding={3}>
                    <VStack gap={3}>
                      {cover && <img src={cover.thumb} alt={cover.caption ?? `Artwork by ${p.displayName}`} width="100%" loading="lazy" />}
                      <VStack gap={1}>
                        <Link href={`/illustrators/${p.id}`} type="large" weight="bold" color="inherit">{p.displayName}</Link>
                        <Token label={a.label} size="sm" color={a.color} />
                      </VStack>
                      {p.bio && <Text maxLines={3}>{p.bio}</Text>}
                      <HStack gap={2} wrap="wrap">
                        {p.styles.slice(0, 3).map((s) => <Token key={s.slug} label={s.name} size="sm" />)}
                      </HStack>
                      {p.priceMin32 && p.priceMax32 && (
                        <HStack gap={2} vAlign="center">
                          <AppIcon name="wallet" size="sm" color="secondary" />
                          <Text weight="bold">{formatMoney(p.priceMin32)} to {formatMoney(p.priceMax32)} for 32 pages</Text>
                        </HStack>
                      )}
                    </VStack>
                  </Card>
                </Lift>
              </Reveal>
            );
          })}
        </Grid>
      )}

      {more && (
        <HStack hAlign="center">
          <Button label="Show more illustrators" variant="secondary" href={`/illustrators${more}`} />
        </HStack>
      )}
    </VStack>
  );
}
