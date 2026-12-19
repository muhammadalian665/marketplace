"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { List, ListItem } from "@astryxdesign/core/List";
import { Heading, Text } from "@astryxdesign/core/Text";
import { api, type PendingReview } from "@/lib/api";
import { describeError, FormMessage } from "@/components/form";

/** FR-MOD-01: oldest first; rejection always carries a reason the illustrator sees (D-08). */
export default function ReviewsPage() {
  const [items, setItems] = useState<PendingReview[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => api.admin.reviewQueue().then((r) => setItems(r.items), (e) => setError(describeError(e).message)), []);
  useEffect(() => void load(), [load]);

  async function decide(p: PendingReview, approve: boolean) {
    const reason = approve ? undefined : window.prompt(`Why is ${p.displayName}'s profile not ready? They will see this.`) ?? "";
    if (!approve && !reason?.trim()) return;
    setError(null);
    try {
      await api.admin.decideReview(p.userId, approve ? "APPROVE" : "REJECT", reason);
      await load();
    } catch (e) {
      setError(describeError(e).message);
    }
  }

  return (
    <VStack gap={6}>
      <Heading level={1}>Illustrator reviews</Heading>
      <FormMessage error={error} />
      {items && items.length === 0 && <Text>Nobody is waiting for review.</Text>}
      {items && items.length > 0 && (
        <Card padding={2}>
          <List>
            {items.map((p) => (
              <ListItem
                key={p.userId}
                label={<Link href={`/illustrators/${p.userId}`} weight="bold">{p.displayName}</Link>}
                description={`Waiting ${p.waitingHours} h · ${p.approvedImages} approved images${p.bio ? ` · ${p.bio.slice(0, 100)}` : ""}`}
                endContent={
                  <HStack gap={2}>
                    <Button label={`Approve ${p.displayName}`} size="sm" variant="primary" onClick={() => decide(p, true)}>Approve</Button>
                    <Button label={`Reject ${p.displayName}`} size="sm" variant="ghost" onClick={() => decide(p, false)}>Reject</Button>
                  </HStack>
                }
              />
            ))}
          </List>
        </Card>
      )}
    </VStack>
  );
}
