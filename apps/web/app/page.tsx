import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Grid } from "@astryxdesign/core/Grid";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Heading, Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { AppIcon } from "@/components/app-icon";
import { Lift, Reveal } from "@/components/motion";
import { RotatingWords } from "@/components/rotating-words";
import { StorybookArt } from "@/components/storybook-art";

const STEPS = [
  { icon: "penTool", title: "Share your story", body: "Publish a project: the book, the age group, the style you dream of and your budget.", variant: "pink" },
  { icon: "compass", title: "Meet the artists", body: "Approved illustrators find your project, read the brief and apply, or you invite them.", variant: "green" },
  { icon: "sparkles", title: "Make the book", body: "Choose one illustrator and bring every spread to life together.", variant: "orange" },
] as const;

/** Home: a living storybook hero, one door for each audience, and how a book comes to life. */
export default function Home() {
  return (
    <VStack gap={10} paddingBlock={6}>
      <Grid columns={{ minWidth: 340, max: 2 }} gap={8}>
        <VStack gap={6} vAlign="center">
          <HStack gap={2} wrap="wrap">
            <Token label="Picture books" color="yellow" />
            <Token label="Early readers" color="blue" />
            <Token label="Bedtime stories" color="pink" />
          </HStack>
          <VStack gap={3}>
            <Heading level={1} type="display-1" textWrap="balance">Every story deserves its illustrator</Heading>
            <RotatingWords prefix="We match authors and artists for" words={["bedtime stories.", "dragon tales.", "alphabet books.", "sea adventures.", "first readers."]} />
          </VStack>
          <Text type="large" color="secondary" textWrap="balance">
            Children&apos;s book authors publish their stories; illustrators with the right hand for them apply. One
            calm place to find each other, talk, and choose.
          </Text>
          <HStack gap={3} wrap="wrap">
            <Button label="Start your book" variant="primary" size="lg" href="/register" icon={<AppIcon name="bookHeart" />} />
            <Button label="Find projects" variant="secondary" size="lg" href="/projects" icon={<AppIcon name="compass" />} />
          </HStack>
        </VStack>
        <StorybookArt />
      </Grid>

      <Grid columns={{ minWidth: 300, max: 2 }} gap={6}>
        <Reveal>
          <Lift>
            <Card variant="yellow" padding={8}>
              <VStack gap={3}>
                <AppIcon name="library" size="lg" />
                <Heading level={2}>For authors</Heading>
                <Text>You wrote the words. Find the hands that will draw them: publish your project, compare portfolios and invite the illustrators whose style fits your story.</Text>
                <HStack>
                  <Button label="Join as an author" variant="primary" href="/register" icon={<AppIcon name="send" />} />
                </HStack>
              </VStack>
            </Card>
          </Lift>
        </Reveal>
        <Reveal delay={120}>
          <Lift tilt={1.2}>
            <Card variant="blue" padding={8}>
              <VStack gap={3}>
                <AppIcon name="palette" size="lg" />
                <Heading level={2}>For illustrators</Heading>
                <Text>Your portfolio is your voice. Show your best spreads, set your prices and get invited to books that need exactly your style.</Text>
                <HStack>
                  <Button label="Join as an illustrator" variant="primary" href="/register" icon={<AppIcon name="brush" />} />
                </HStack>
              </VStack>
            </Card>
          </Lift>
        </Reveal>
      </Grid>

      <VStack gap={6}>
        <Reveal>
          <VStack gap={1}>
            <Heading level={2} type="display-3">How a book comes to life</Heading>
            <Text color="secondary">Three steps from a manuscript to a matched illustrator.</Text>
          </VStack>
        </Reveal>
        <Grid columns={{ minWidth: 240, max: 3 }} gap={6}>
          {STEPS.map((s, i) => (
            <Reveal key={s.title} delay={i * 140}>
              <Lift tilt={i % 2 ? 1 : -1}>
                <Card variant={s.variant} padding={6}>
                  <VStack gap={2}>
                    <HStack gap={3} vAlign="center">
                      <Text type="display-3" aria-hidden="true">{i + 1}</Text>
                      <AppIcon name={s.icon} size="lg" />
                    </HStack>
                    <Heading level={3}>{s.title}</Heading>
                    <Text>{s.body}</Text>
                  </VStack>
                </Card>
              </Lift>
            </Reveal>
          ))}
        </Grid>
      </VStack>

      <Reveal>
        <Card variant="pink" padding={10}>
          <VStack gap={4} hAlign="center">
            <Heading level={2} type="display-3" justify="center">Your story is waiting for its pictures</Heading>
            <Text justify="center">It takes five minutes to publish a project. Illustrators start reading the same day.</Text>
            <HStack gap={3} wrap="wrap" hAlign="center">
              <Button label="Start your book" variant="primary" size="lg" href="/register" icon={<AppIcon name="bookHeart" />} />
              <Button label="Browse projects" variant="secondary" size="lg" href="/projects" icon={<AppIcon name="compass" />} />
            </HStack>
          </VStack>
        </Card>
      </Reveal>
    </VStack>
  );
}
