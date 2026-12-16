import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Divider } from "@astryxdesign/core/Divider";
import { Grid } from "@astryxdesign/core/Grid";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { Heading, Text } from "@astryxdesign/core/Text";
import type { ProjectTeaser, PublicIllustrator, ReferenceItem } from "@/lib/api";
import { serverGet } from "@/lib/server-api";
import { AppIcon } from "@/components/app-icon";
import { ArtWall, type Artwork } from "@/components/art-wall";
import { Reveal } from "@/components/motion";
import { ProjectCard } from "@/components/project-card";

/** Enough tiles for the wall to read as a wall, repeating real work when there is little yet. */
const WALL_SIZE = 16;

export const dynamic = "force-dynamic";

/** Home: the gallery-hero template - a headline resolving into a wall of real portfolio work. */
export default async function Home() {
  const [illustrators, projects, genres, ages] = await Promise.all([
    serverGet<{ items: PublicIllustrator[] }>("/illustrators?limit=24", 60).catch(() => null),
    serverGet<{ items: ProjectTeaser[] }>("/projects?limit=3", 0).catch(() => null),
    serverGet<{ items: ReferenceItem[] }>("/reference/genres", 300).catch(() => null),
    serverGet<{ items: ReferenceItem[] }>("/reference/age-groups", 300).catch(() => null),
  ]);
  const work: Artwork[] = (illustrators?.items ?? []).flatMap((i) => i.portfolio.map((p) => ({ id: p.id, image: p.image, thumb: p.thumb, caption: p.caption, illustratorName: i.displayName })));
  const wall = work.length ? Array.from({ length: Math.max(WALL_SIZE, work.length) }, (_, n) => work[n % work.length]!) : [];
  const names = new Map([...(genres?.items ?? []), ...(ages?.items ?? [])].map((r) => [r.id, r.name]));
  const open = projects?.items ?? [];

  return (
    <VStack gap={10} paddingBlock={8}>
      <VStack gap={6} hAlign="center">
        <VStack gap={4} hAlign="center">
          <Text type="label" color="accent">Children&apos;s book illustration</Text>
          <Heading level={1} type="display-1" justify="center" textWrap="balance">
            Find the artist your story has been waiting for
          </Heading>
          <Text type="large" color="secondary" justify="center" textWrap="balance">
            Authors post picture-book projects. Approved illustrators show their best work and apply. You choose the hand that
            draws your world.
          </Text>
        </VStack>
        <HStack gap={3} wrap="wrap" hAlign="center">
          <Button label="Explore illustrators" variant="primary" size="lg" href="/illustrators" icon={<AppIcon name="palette" />} />
          <Button label="Browse open projects" variant="secondary" size="lg" href="/projects" icon={<AppIcon name="compass" />} />
        </HStack>
      </VStack>

      {wall.length > 0 && <ArtWall artworks={wall} />}

      <Divider />

      <Grid columns={{ minWidth: 320, max: 2 }} gap={6}>
        <Reveal>
          <Card padding={8} height="100%">
            <VStack gap={4}>
              <AppIcon name="library" size="lg" color="accent" />
              <Heading level={2}>For authors</Heading>
              <Text color="secondary">
                Describe your story once: the age group, the mood, the budget and when you need the pictures. Illustrators who
                fit apply, and you compare their real portfolios side by side.
              </Text>
              <HStack>
                <Button label="Post a project" variant="primary" href="/register" icon={<AppIcon name="send" />} />
              </HStack>
            </VStack>
          </Card>
        </Reveal>
        <Reveal delay={120}>
          <Card padding={8} height="100%">
            <VStack gap={4}>
              <AppIcon name="brush" size="lg" color="accent" />
              <Heading level={2}>For illustrators</Heading>
              <Text color="secondary">
                Your portfolio is your pitch. Show up to twenty pieces, set your prices, and get invited to books that need
                exactly your style.
              </Text>
              <HStack>
                <Button label="Create your portfolio" variant="primary" href="/register" icon={<AppIcon name="sparkles" />} />
              </HStack>
            </VStack>
          </Card>
        </Reveal>
      </Grid>

      {open.length > 0 && (
        <VStack gap={5}>
          <Reveal>
            <HStack gap={4} vAlign="end" wrap="wrap">
              <StackItem size="fill">
                <VStack gap={1}>
                  <Heading level={2}>Stories looking for pictures</Heading>
                  <Text color="secondary">The newest open projects from authors.</Text>
                </VStack>
              </StackItem>
              <Button label="See all projects" variant="ghost" href="/projects" endContent={<AppIcon name="arrowRight" size="sm" />} />
            </HStack>
          </Reveal>
          <Grid columns={{ minWidth: 280, max: 3 }} gap={6}>
            {open.map((p, i) => (
              <Reveal key={p.id} delay={i * 110}>
                <ProjectCard p={p} names={names} />
              </Reveal>
            ))}
          </Grid>
        </VStack>
      )}

      <Reveal>
        <Card padding={10} elevation="med">
          <VStack gap={4} hAlign="center">
            <Heading level={2} type="display-3" justify="center">Every story deserves its illustrator</Heading>
            <Text color="secondary" justify="center">Free to join. Publishing a project takes about five minutes.</Text>
            <HStack gap={3} wrap="wrap" hAlign="center">
              <Button label="Get started" variant="primary" size="lg" href="/register" icon={<AppIcon name="bookHeart" />} />
              <Button label="Explore illustrators" variant="secondary" size="lg" href="/illustrators" icon={<AppIcon name="palette" />} />
            </HStack>
          </VStack>
        </Card>
      </Reveal>
    </VStack>
  );
}
