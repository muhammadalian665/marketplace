import type { CSSProperties } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AspectRatio } from "@astryxdesign/core/AspectRatio";
import { Card } from "@astryxdesign/core/Card";
import { Center } from "@astryxdesign/core/Center";
import { Grid } from "@astryxdesign/core/Grid";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Heading, Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { formatMoney, type PublicIllustrator } from "@/lib/api";
import { serverGet } from "@/lib/server-api";
import { InvitePanel } from "@/components/invite-panel";
import { FavouriteButton } from "@/components/favourite-button";
import { ReportButton } from "@/components/report-button";

type Props = { params: Promise<{ id: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Frame and image styles from the classic-gallery template.
const outer: CSSProperties = { maxWidth: 1200, width: "100%" };
const textCenter: CSSProperties = { textAlign: "center" };
const imageFrame: CSSProperties = { borderRadius: "var(--radius-container)" };
const imgFill: CSSProperties = { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" };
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

  return (
    <Center axis="horizontal">
      <VStack gap={8} style={outer}>
        <Center axis="horizontal">
          <Card variant="yellow" padding={8} maxWidth={760}>
            <VStack gap={4} hAlign="center" style={textCenter}>
              <VStack gap={2} hAlign="center">
                <Heading level={1} type="display-2">{p.displayName}</Heading>
                <Text color="secondary">
                  Children&apos;s book illustrator{country ? ` · ${country}` : ""}
                  {p.booksIllustrated ? ` · ${p.booksIllustrated} books illustrated` : ""}
                </Text>
              </VStack>
              <HStack gap={2} wrap="wrap" hAlign="center">
                {[...p.styles, ...p.genres, ...p.ageGroups].map((t) => <Token key={t.slug} label={t.name} size="sm" />)}
              </HStack>
            </VStack>
          </Card>
        </Center>

        <VStack gap={4}>
          <Heading level={2} type="display-3">Portfolio</Heading>
          <Grid columns={{ minWidth: 260, repeat: "fit" }} gap={8}>
            {p.portfolio.map((item, i) => (
              <VStack key={item.id} gap={2}>
                <AspectRatio ratio={4 / 3} style={imageFrame}>
                  <a href={item.image} style={imgFill}>
                    <img src={item.thumb} alt={item.caption ?? `Artwork ${i + 1} by ${p.displayName}`} loading={i < 3 ? "eager" : "lazy"} style={imgFill} />
                  </a>
                </AspectRatio>
                {item.caption && <Text type="supporting" color="secondary">{item.caption}</Text>}
              </VStack>
            ))}
          </Grid>
        </VStack>

        <Card variant="blue" padding={8}>
          <VStack gap={3}>
            <Heading level={2}>Working together</Heading>
            {p.bio && <Text style={preLine}>{p.bio}</Text>}
            {p.priceMin32 && p.priceMax32 && (
              <Text>
                <Text weight="semibold">Typical price for a 32-page picture book:</Text> {formatMoney(p.priceMin32)} to {formatMoney(p.priceMax32)}
              </Text>
            )}
            {p.perSpreadRate && (
              <Text>
                <Text weight="semibold">Per spread:</Text> {formatMoney(p.perSpreadRate)}
              </Text>
            )}
            <Text weight="semibold">
              {AVAILABILITY[p.availability]}
              {from && ` from ${from}`}
            </Text>
            <Text type="supporting" color="secondary">Authors invite illustrators from a published project.</Text>
          </VStack>
        </Card>

        <FavouriteButton targetId={p.id} forRole="AUTHOR" name={p.displayName} />
        <ReportButton targetType="PROFILE" targetId={p.id} what="this profile" />
        <InvitePanel illustratorId={p.id} illustratorName={p.displayName} />
      </VStack>
    </Center>
  );
}
