import type { ReactNode } from "react";
import { Card } from "@astryxdesign/core/Card";
import { Center } from "@astryxdesign/core/Center";
import { Grid } from "@astryxdesign/core/Grid";
import { VStack } from "@astryxdesign/core/Layout";
import { Heading, Text } from "@astryxdesign/core/Text";
import { StorybookArt } from "@/components/storybook-art";

/**
 * The login-card template frame shared by the sign-in, registration and recovery
 * pages, with the storybook art beside it on wide screens (it wraps below on narrow ones).
 */
export function AuthCard({ title, subtitle, children, footer }: { title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <Center axis="horizontal" paddingBlock={6}>
      <Grid columns={{ minWidth: 340, max: 2 }} gap={10} maxWidth={1040} width="100%">
        <Card padding={8} width="100%" maxWidth={460}>
          <VStack gap={4} hAlign="stretch">
            <VStack gap={1} hAlign="center">
              <Heading level={2} accessibilityLevel={1}>{title}</Heading>
              {subtitle && <Text type="body" color="secondary" size="sm" justify="center">{subtitle}</Text>}
            </VStack>
            {children}
            {footer && <VStack hAlign="center">{footer}</VStack>}
          </VStack>
        </Card>
        <Center>
          <VStack gap={4} hAlign="center">
            <StorybookArt />
            <Text type="large" color="secondary" justify="center" textWrap="balance">
              Where stories find their pictures.
            </Text>
          </VStack>
        </Center>
      </Grid>
    </Center>
  );
}
