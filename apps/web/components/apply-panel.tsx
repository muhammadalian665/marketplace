"use client";

import { useEffect, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { TextArea } from "@astryxdesign/core/TextArea";
import { Heading, Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { api, type MyCandidacy } from "@/lib/api";
import { describeError, FormMessage } from "@/components/form";
import { CANDIDACY_STATUS } from "@/lib/project-labels";

/** FR-CAND-01: an approved illustrator applies to the project they are reading, once. */
export function ApplyPanel({ projectId, title }: { projectId: string; title: string }) {
  const [mine, setMine] = useState<MyCandidacy | null | undefined>(undefined);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.myCandidacies().then(
      (r) => setMine(r.items.find((c) => c.projectId === projectId) ?? null),
      () => setMine(null),
    );
  }, [projectId]);

  if (mine === undefined) return null;

  if (mine) {
    const s = CANDIDACY_STATUS[mine.status];
    return (
      <Card variant="green" padding={6}>
        <VStack gap={2}>
          <HStack gap={2} vAlign="center" wrap="wrap">
            <Heading level={2}>You applied to this project</Heading>
            <Token label={s.label} color={s.color} />
          </HStack>
          <Text>The author will see your message and portfolio. <Link href="/my-applications">See all your applications</Link></Text>
        </VStack>
      </Card>
    );
  }

  async function apply() {
    setError(null);
    try {
      setMine(await api.apply(projectId, message.trim() || null));
    } catch (err) {
      setError(describeError(err).message);
    }
  }

  return (
    <Card variant="yellow" padding={6}>
      <VStack gap={4}>
        <VStack gap={1}>
          <Heading level={2}>Apply to illustrate “{title}”</Heading>
          <Text>Say why your style fits this story. The author sees your message with your portfolio.</Text>
        </VStack>
        <FormMessage error={error} />
        <TextArea label="Message to the author (optional)" value={message} onChange={setMessage} rows={4} maxLength={5000} />
        <HStack>
          <Button label="Send application" variant="primary" clickAction={apply} />
        </HStack>
      </VStack>
    </Card>
  );
}
