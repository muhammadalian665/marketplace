"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { List, ListItem } from "@astryxdesign/core/List";
import { Heading, Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { api, type Candidate } from "@/lib/api";
import { describeError, FormMessage } from "@/components/form";
import { CANDIDACY_STATUS } from "@/lib/project-labels";

/** The author's applicants for one project, with decline (FR-CAND-08). Selection comes next. */
export function Applicants({ projectId }: { projectId: string }) {
  const [items, setItems] = useState<Candidate[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => api.candidates(projectId).then((r) => setItems(r.items), (e) => setError(describeError(e).message)), [projectId]);
  useEffect(() => void load(), [load]);

  async function decline(c: Candidate) {
    if (!window.confirm(`Decline ${c.illustratorName}? They will be told they were not selected, and this cannot be undone.`)) return;
    setError(null);
    try {
      await api.declineCandidate(c.id);
      await load();
    } catch (err) {
      setError(describeError(err).message);
    }
  }

  if (error) return <FormMessage error={error} />;
  if (!items) return <Text role="status">Loading applicants…</Text>;
  const active = items.filter((c) => c.status === "CONSIDERING").length;

  return (
    <VStack gap={3}>
      <HStack gap={2} vAlign="center">
        <Heading level={2}>Applicants</Heading>
        <Token label={`${active} under consideration`} size="sm" color="blue" />
      </HStack>
      {items.length === 0 ? (
        <Card variant="blue" padding={6}>
          <Text>No applications yet. Approved illustrators who find your project can apply; you will see them here.</Text>
        </Card>
      ) : (
        <Card padding={2}>
          <List>
            {items.map((c) => {
              const s = CANDIDACY_STATUS[c.status];
              return (
                <ListItem
                  key={c.id}
                  label={
                    <HStack gap={2} vAlign="center" wrap="wrap">
                      <Link href={`/illustrators/${c.illustratorId}`} weight="bold">{c.illustratorName}</Link>
                      <Token label={s.label} size="sm" color={s.color} />
                    </HStack>
                  }
                  description={<Text type="supporting">{c.message ?? "No message."}</Text>}
                  endContent={
                    c.status === "CONSIDERING" ? (
                      <StackItem>
                        <Button label={`Decline ${c.illustratorName}`} size="sm" variant="ghost" onClick={() => decline(c)}>Decline</Button>
                      </StackItem>
                    ) : undefined
                  }
                />
              );
            })}
          </List>
        </Card>
      )}
    </VStack>
  );
}
