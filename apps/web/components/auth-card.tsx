import type { ReactNode } from "react";
import { Card } from "@astryxdesign/core/Card";
import { Center } from "@astryxdesign/core/Center";
import { VStack } from "@astryxdesign/core/Layout";
import { Heading, Text } from "@astryxdesign/core/Text";

/** The login-card template frame shared by the sign-in, registration and recovery pages. */
export function AuthCard({ title, subtitle, children, footer }: { title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <Center axis="horizontal" paddingBlock={10}>
        <Card padding={8} width="100%" maxWidth={460} elevation="med">
          <VStack gap={4} hAlign="stretch">
            <VStack gap={1} hAlign="center">
              <Heading level={2} accessibilityLevel={1}>{title}</Heading>
              {subtitle && <Text type="body" color="secondary" size="sm" justify="center">{subtitle}</Text>}
            </VStack>
            {children}
            {footer && <VStack hAlign="center">{footer}</VStack>}
          </VStack>
        </Card>
    </Center>
  );
}
