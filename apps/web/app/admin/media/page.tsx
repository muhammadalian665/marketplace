"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Grid } from "@astryxdesign/core/Grid";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Heading, Text } from "@astryxdesign/core/Text";
import { api, type ReviewImage } from "@/lib/api";
import { describeError, FormMessage } from "@/components/form";

/** FR-MOD-02: images the screening was unsure about; nothing is public until a person decides. */
export default function MediaReviewPage() {
  const [items, setItems] = useState<ReviewImage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => api.admin.media().then((r) => setItems(r.items), (e) => setError(describeError(e).message)), []);
  useEffect(() => void load(), [load]);

  async function decide(i: ReviewImage, approve: boolean) {
    setError(null);
    try {
      await api.admin.decideMedia(i.id, approve ? "APPROVE" : "REJECT");
      await load();
    } catch (e) {
      setError(describeError(e).message);
    }
  }

  return (
    <VStack gap={6}>
      <Heading level={1}>Images to review</Heading>
      <FormMessage error={error} />
      {items && items.length === 0 && <Text>No images are waiting.</Text>}
      <Grid columns={{ minWidth: 240, max: 3 }} gap={4}>
        {(items ?? []).map((i) => (
          <Card key={i.id} padding={3}>
            <VStack gap={2}>
              <img src={i.previewUrl} alt={`Uploaded by ${i.ownerName}`} width="100%" />
              <Text weight="bold">{i.ownerName}</Text>
              <Text type="supporting">{i.purpose.toLowerCase()} · {new Date(i.createdAt).toLocaleDateString("en-GB")}</Text>
              <HStack gap={2}>
                <Button label="Approve" size="sm" variant="primary" onClick={() => decide(i, true)} />
                <Button label="Reject" size="sm" variant="ghost" onClick={() => decide(i, false)} />
              </HStack>
            </VStack>
          </Card>
        ))}
      </Grid>
    </VStack>
  );
}
