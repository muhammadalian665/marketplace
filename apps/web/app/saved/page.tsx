"use client";

import { useEffect, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { List, ListItem } from "@astryxdesign/core/List";
import { Heading, Text } from "@astryxdesign/core/Text";
import { api, type Favourite } from "@/lib/api";
import { useMe } from "@/lib/use-me";
import { describeError, FormMessage } from "@/components/form";

/** FR-DISC-06: the caller's saved illustrators (authors) or projects (illustrators). */
export default function SavedPage() {
  const { me } = useMe();
  const [items, setItems] = useState<Favourite[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (me) void api.favourites().then((r) => setItems(r.items), (e) => setError(describeError(e).message));
  }, [me]);

  async function remove(f: Favourite) {
    await api.unfavourite(f.targetId);
    setItems((prev) => (prev ?? []).filter((x) => x.targetId !== f.targetId));
  }

  if (!items) return error ? <FormMessage error={error} /> : <Text role="status">Loading…</Text>;
  const authors = me?.role === "AUTHOR";
  return (
    <VStack gap={6}>
      <VStack gap={1}>
        <Heading level={1}>{authors ? "Saved illustrators" : "Saved projects"}</Heading>
        <Text color="secondary">Only you can see this list.</Text>
      </VStack>
      {items.length === 0 ? (
        <Card variant="yellow" padding={8}>
          <VStack gap={3} hAlign="start">
            <Text>{authors ? "Save illustrators you like from their profile." : "Save projects you like from the project page."}</Text>
            <Button label={authors ? "Browse illustrators" : "Find projects"} variant="primary" href={authors ? "/illustrators" : "/projects"} />
          </VStack>
        </Card>
      ) : (
        <Card padding={2}>
          <List>
            {items.map((f) => (
              <ListItem
                key={f.targetId}
                label={<Link href={f.targetType === "ILLUSTRATOR" ? `/illustrators/${f.targetId}` : `/projects/${f.targetId}`} weight="bold">{f.label}</Link>}
                description={`Saved ${new Date(f.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}`}
                endContent={<Button label={`Remove ${f.label}`} size="sm" variant="ghost" onClick={() => remove(f)}>Remove</Button>}
              />
            ))}
          </List>
        </Card>
      )}
    </VStack>
  );
}
