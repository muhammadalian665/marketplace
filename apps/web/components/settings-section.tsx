import type { ReactNode } from "react";
import { Grid } from "@astryxdesign/core/Grid";
import { VStack } from "@astryxdesign/core/Layout";
import { Heading, Text } from "@astryxdesign/core/Text";

/** One section of the settings template: title and description beside its controls. */
export function SettingsSection({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <Grid columns={{ minWidth: 320, max: 3 }} gap={10}>
      <VStack gap={1}>
        <Heading level={3} accessibilityLevel={2}>{title}</Heading>
        {description && <Text type="supporting" color="secondary">{description}</Text>}
      </VStack>
      <VStack gap={4}>{children}</VStack>
    </Grid>
  );
}
