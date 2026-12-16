import { Button } from "@astryxdesign/core/Button";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Heading, Text } from "@astryxdesign/core/Text";

/** Home: the centered-hero template's headline stack. */
export default function Home() {
  return (
    <VStack gap={10} paddingBlock={10}>
      <VStack gap={6} hAlign="center">
        <VStack gap={3} hAlign="center">
          <Heading level={1} type="display-2" justify="center" textWrap="balance">
            Find the illustrator your story needs
          </Heading>
          <Text type="body" color="secondary" justify="center" textWrap="balance">
            Authors publish projects and invite approved illustrators. Illustrators show their portfolios and apply.
          </Text>
        </VStack>
        <HStack gap={3}>
          <Button label="Create an account" variant="primary" size="lg" href="/register" />
          <Button label="Sign in" variant="secondary" size="lg" href="/sign-in" />
        </HStack>
      </VStack>
    </VStack>
  );
}
