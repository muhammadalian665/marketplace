"use client";

import { useEffect, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { List, ListItem } from "@astryxdesign/core/List";
import { Heading, Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { api, formatMoney, type Project } from "@/lib/api";
import { useMe } from "@/lib/use-me";
import { describeError, FormMessage } from "@/components/form";
import { formatDate, PROJECT_STATUS } from "@/lib/project-labels";

/** GET /me/projects: an author's own book projects, newest first. */
export default function MyProjectsPage() {
  const { me } = useMe();
  const [items, setItems] = useState<Project[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (me?.role === "AUTHOR") api.myProjects().then((r) => setItems(r.items), (e) => setError(describeError(e).message));
  }, [me]);

  if (me && me.role !== "AUTHOR") return <Text>Projects are created by authors.</Text>;
  if (error) return <FormMessage error={error} />;
  if (!items) return <Text role="status">Loading…</Text>;

  return (
    <VStack gap={6}>
      <HStack gap={4} vAlign="center" wrap="wrap">
        <StackItem size="fill">
          <VStack gap={1}>
            <Heading level={1}>My book projects</Heading>
            <Text color="secondary">Describe your story, publish it, and meet the illustrators who want to draw it.</Text>
          </VStack>
        </StackItem>
        <Button label="Start a new book" variant="primary" size="lg" href="/projects/new" />
      </HStack>

      {items.length === 0 ? (
        <Card variant="yellow" padding={8}>
          <VStack gap={3} hAlign="start">
            <Heading level={2}>Your first book starts here</Heading>
            <Text>Tell illustrators about your story: who it is for, the mood you imagine, your budget and when you need the pictures.</Text>
            <Button label="Start a new book" variant="primary" href="/projects/new" />
          </VStack>
        </Card>
      ) : (
        <Card padding={2}>
          <List>
            {items.map((p) => (
              <ListItem
                key={p.id}
                href={`/projects/${p.id}`}
                label={<Text weight="bold">{p.title}</Text>}
                description={`${formatMoney(p.budgetMin)} to ${formatMoney(p.budgetMax)} · ${p.pageCount} pages · deliver by ${formatDate(p.deadline)}`}
                endContent={<Token label={PROJECT_STATUS[p.status].label} color={PROJECT_STATUS[p.status].color} size="sm" />}
              />
            ))}
          </List>
        </Card>
      )}
    </VStack>
  );
}
