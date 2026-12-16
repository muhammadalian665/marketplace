import { ClickableCard } from "@astryxdesign/core/ClickableCard";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Heading, Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { formatMoney, type ProjectTeaser } from "@/lib/api";
import { formatDate } from "@/lib/project-labels";
import { AppIcon } from "@/components/app-icon";

/** A project as a typographic card: genre, title, the pitch and the numbers that matter. */
export function ProjectCard({ p, names }: { p: ProjectTeaser; names: Map<string, string> }) {
  return (
    <ClickableCard href={`/projects/${p.id}`} label={`${p.title}, by ${p.authorName}`} padding={6} height="100%">
      <VStack gap={4} height="100%">
        <HStack gap={2} wrap="wrap">
          <Token label={names.get(p.genreId) ?? "Picture book"} size="sm" color="orange" />
          <Token label={names.get(p.ageGroupId) ?? "Children"} size="sm" color="blue" />
        </HStack>
        <VStack gap={1}>
          <Heading level={3}>{p.title}</Heading>
          <Text type="supporting">by {p.authorName}</Text>
        </VStack>
        <Text color="secondary" maxLines={3}>{p.publicSummary}</Text>
        <HStack gap={4} wrap="wrap" vAlign="center">
          <HStack gap={1} vAlign="center">
            <AppIcon name="wallet" size="sm" color="accent" />
            <Text weight="semibold">{formatMoney(p.budgetMin)}–{formatMoney(p.budgetMax)}</Text>
          </HStack>
          <HStack gap={1} vAlign="center">
            <AppIcon name="bookOpen" size="sm" color="secondary" />
            <Text type="supporting">{p.pageCount} pages</Text>
          </HStack>
          <HStack gap={1} vAlign="center">
            <AppIcon name="calendar" size="sm" color="secondary" />
            <Text type="supporting">{formatDate(p.deadline)}</Text>
          </HStack>
        </HStack>
      </VStack>
    </ClickableCard>
  );
}
