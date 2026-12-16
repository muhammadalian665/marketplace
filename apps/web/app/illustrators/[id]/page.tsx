import type { CSSProperties } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card } from "@astryxdesign/core/Card";
import { Grid } from "@astryxdesign/core/Grid";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { Heading, Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { formatMoney, type PublicIllustrator } from "@/lib/api";
import { serverGet } from "@/lib/server-api";
import { AppIcon } from "@/components/app-icon";
import { ArtWall } from "@/components/art-wall";

type Props = { params: Promise<{ id: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const preLine: CSSProperties = { whiteSpace: "pre-line" };

async function load(id: string): Promise<PublicIllustrator | null> {
  return UUID.test(id) ? serverGet<PublicIllustrator>(`/illustrators/${id}`) : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await load((await params).id);
  if (!p) return { title: "Illustrator not found" };
  return {
    title: `${p.displayName}, children's book illustrator`,
    description: p.bio?.slice(0, 160) ?? `Portfolio of ${p.displayName}`,
    openGraph: { images: p.portfolio[0] ? [p.portfolio[0].image] : [] },
  };
}

const AVAILABILITY: Record<PublicIllustrator["availability"], string> = {
  AVAILABLE: "Available for new projects",
  LIMITED: "Limited availability",
  NOT_TAKING_WORK: "Not taking new work",
};

/** Public illustrator profile and portfolio, server-rendered for search engines (ADR-003, BR-14). */
export default async function IllustratorPage({ params }: Props) {
  const p = await load((await params).id);
  if (!p) notFound();
  const country = p.country ? new Intl.DisplayNames(["en-GB"], { type: "region" }).of(p.country) : null;
  const from = p.availableFrom
    ? new Date(`${p.availableFrom}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
    : null;

  const art = p.portfolio.map((i) => ({ id: i.id, image: i.image, thumb: i.thumb, caption: i.caption, illustratorName: p.displayName }));

  return (
    <VStack gap={8} paddingBlock={4}>
      <Grid columns={{ minWidth: 320, max: 3 }} gap={8}>
        <VStack gap={4}>
          <HStack gap={1} vAlign="center"><AppIcon name="arrowLeft" size="sm" color="accent" /><Link href="/illustrators">All illustrators</Link></HStack>
          <Text type="label" color="accent">Children&apos;s book illustrator</Text>
          <Heading level={1} type="display-2">{p.displayName}</Heading>
          <Text color="secondary">
            {[country, p.booksIllustrated ? `${p.booksIllustrated} books illustrated` : null].filter(Boolean).join(" · ")}
          </Text>
          <HStack gap={2} wrap="wrap">
            {[...p.styles, ...p.genres, ...p.ageGroups].map((t) => <Token key={t.slug} label={t.name} size="sm" />)}
          </HStack>
        </VStack>
        <StackItem>
          {p.bio && <Text type="large" style={preLine}>{p.bio}</Text>}
        </StackItem>
        <Card padding={6} elevation="low">
          <VStack gap={3}>
            <HStack gap={2} vAlign="center">
              <AppIcon name="sparkles" size="sm" color="accent" />
              <Text weight="semibold">
                {AVAILABILITY[p.availability]}
                {from && ` from ${from}`}
              </Text>
            </HStack>
            {p.priceMin32 && p.priceMax32 && (
              <VStack gap={0}>
                <Text type="supporting">Typical 32-page picture book</Text>
                <Text type="large" weight="bold">{formatMoney(p.priceMin32)} to {formatMoney(p.priceMax32)}</Text>
              </VStack>
            )}
            {p.perSpreadRate && <Text type="supporting">Per spread: {formatMoney(p.perSpreadRate)}</Text>}
            <Text type="supporting" color="secondary">Authors invite illustrators from a published project.</Text>
          </VStack>
        </Card>
      </Grid>

      <VStack gap={4}>
        <Heading level={2}>Portfolio</Heading>
        <ArtWall artworks={art} />
      </VStack>
    </VStack>
  );
}
