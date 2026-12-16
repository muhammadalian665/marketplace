import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Grid } from "@astryxdesign/core/Grid";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Heading, Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { StorybookArt } from "@/components/storybook-art";

const STEPS = [
  { n: "1", title: "Share your story", body: "Authors publish a project: the book, the age group and the style they dream of.", variant: "pink" },
  { n: "2", title: "Meet the artists", body: "Browse approved illustrators' portfolios, or let them apply to your project.", variant: "green" },
  { n: "3", title: "Make the book", body: "Agree on the work and bring every page to life together.", variant: "orange" },
] as const;

/** Home: side-gallery hero (copy beside the art), then one door for each audience. */
export default function Home() {
  return (
    <VStack gap={10} paddingBlock={6}>
      <Grid columns={{ minWidth: 320, max: 2 }} gap={8}>
        <VStack gap={5} vAlign="center">
          <HStack gap={2} wrap="wrap">
            <Token label="Picture books" color="yellow" />
            <Token label="Early readers" color="blue" />
            <Token label="Bedtime stories" color="pink" />
          </HStack>
          <Heading level={1} type="display-1" textWrap="balance">
            Every story deserves its illustrator
          </Heading>
          <Text type="large" color="secondary" textWrap="balance">
            A marketplace where children&apos;s book authors meet the artists who will draw their worlds:
            watercolour foxes, ink-line dragons, bright cartoon kites and everything in between.
          </Text>
          <HStack gap={3} wrap="wrap">
            <Button label="Start your book" variant="primary" size="lg" href="/register" />
            <Button label="Show your portfolio" variant="secondary" size="lg" href="/register" />
          </HStack>
        </VStack>
        <StorybookArt />
      </Grid>

      <Grid columns={{ minWidth: 300, max: 2 }} gap={6}>
        <Card variant="yellow" padding={8}>
          <VStack gap={3}>
            <Heading level={2}>For authors</Heading>
            <Text>
              You wrote the words. Find the hands that will draw them. Publish your project, compare portfolios
              and invite the illustrators whose style fits your story.
            </Text>
            <HStack>
              <Button label="Join as an author" variant="primary" href="/register" />
            </HStack>
          </VStack>
        </Card>
        <Card variant="blue" padding={8}>
          <VStack gap={3}>
            <Heading level={2}>For illustrators</Heading>
            <Text>
              Your portfolio is your voice. Show your best spreads, set your prices and get invited to books that
              need exactly your style.
            </Text>
            <HStack>
              <Button label="Join as an illustrator" variant="primary" href="/register" />
            </HStack>
          </VStack>
        </Card>
      </Grid>

      <VStack gap={5}>
        <Heading level={2}>How a book comes to life</Heading>
        <Grid columns={{ minWidth: 240, max: 3 }} gap={6}>
          {STEPS.map((s) => (
            <Card key={s.n} variant={s.variant} padding={6}>
              <VStack gap={2}>
                <Text type="display-3" aria-hidden="true">{s.n}</Text>
                <Heading level={3}>{s.title}</Heading>
                <Text>{s.body}</Text>
              </VStack>
            </Card>
          ))}
        </Grid>
      </VStack>
    </VStack>
  );
}
