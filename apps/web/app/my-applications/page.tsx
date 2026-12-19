"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { List, ListItem } from "@astryxdesign/core/List";
import { Heading, Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { api, type MyCandidacy } from "@/lib/api";
import { useMe } from "@/lib/use-me";
import { describeError, FormMessage } from "@/components/form";
import { CANDIDACY_STATUS } from "@/lib/project-labels";

/** FR-CAND-11: an illustrator's applications, with withdraw (FR-CAND-09) and stepping back from a selection (FR-CAND-10). */
export default function MyApplicationsPage() {
  const { me } = useMe();
  const [items, setItems] = useState<MyCandidacy[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => api.myCandidacies().then((r) => setItems(r.items), (e) => setError(describeError(e).message)), []);
  useEffect(() => {
    if (me?.role === "ILLUSTRATOR") void load();
  }, [me, load]);

  async function withdraw(c: MyCandidacy) {
    if (!window.confirm(`Withdraw from “${c.projectTitle}”? You cannot apply to it again.`)) return;
    setError(null);
    try {
      await api.withdraw(c.id);
      await load();
    } catch (err) {
      setError(describeError(err).message);
    }
  }

  async function answer(c: MyCandidacy, accept: boolean) {
    if (!c.pendingInvitation) return;
    if (!accept && !window.confirm(`Decline the invitation to “${c.projectTitle}”? This cannot be undone.`)) return;
    setError(null);
    try {
      await (accept ? api.acceptInvitation(c.pendingInvitation.id) : api.declineInvitation(c.pendingInvitation.id));
      await load();
    } catch (err) {
      setError(describeError(err).message);
    }
  }

  async function stepBack(c: MyCandidacy) {
    if (!window.confirm(`Step back from “${c.projectTitle}”? The author will be told, and the project opens to other illustrators again.`)) return;
    setError(null);
    try {
      await api.cancelSelection(c.id);
      await load();
    } catch (err) {
      setError(describeError(err).message);
    }
  }

  if (me && me.role !== "ILLUSTRATOR") return <Text>This page is for illustrators.</Text>;
  if (!items) return <Text role="status">Loading…</Text>;

  return (
    <VStack gap={6}>
      <HStack gap={4} vAlign="center" wrap="wrap">
        <StackItem size="fill">
          <VStack gap={1}>
            <Heading level={1}>My applications</Heading>
            <Text color="secondary">Your invitations and applications, and where each one stands.</Text>
          </VStack>
        </StackItem>
        <Button label="Find projects" variant="primary" href="/projects" />
      </HStack>
      <FormMessage error={error} />
      {items.length === 0 ? (
        <Card variant="yellow" padding={8}>
          <VStack gap={3} hAlign="start">
            <Heading level={2}>No applications yet</Heading>
            <Text>Browse open projects and apply to the stories that fit your style.</Text>
            <Button label="Find projects" variant="primary" href="/projects" />
          </VStack>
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
                      <Link href={`/projects/${c.projectId}`} weight="bold">{c.projectTitle}</Link>
                      <Token label={s.label} size="sm" color={s.color} />
                    </HStack>
                  }
                  description={
                    c.pendingInvitation
                      ? `You are invited. Answer by ${new Date(c.pendingInvitation.expiresAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.`
                      : `${c.source === "INVITATION" ? "Invited" : "Applied"} ${new Date(c.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`
                  }
                  endContent={
                    <HStack gap={2}>
                      <Button label={`Message about ${c.projectTitle}`} size="sm" variant="secondary" href={`/messages?candidacy=${c.id}`}>Message</Button>
                    {c.pendingInvitation ? (
                      <HStack gap={2}>
                        <Button label={`Accept invitation to ${c.projectTitle}`} size="sm" variant="primary" onClick={() => answer(c, true)}>Accept</Button>
                        <Button label={`Decline invitation to ${c.projectTitle}`} size="sm" variant="ghost" onClick={() => answer(c, false)}>Decline</Button>
                      </HStack>
                    ) : c.status === "CONSIDERING" ? (
                      <Button label={`Withdraw from ${c.projectTitle}`} size="sm" variant="ghost" onClick={() => withdraw(c)}>Withdraw</Button>
                    ) : c.status === "SELECTED" ? (
                      <Button label={`Step back from ${c.projectTitle}`} size="sm" variant="ghost" onClick={() => stepBack(c)}>Step back</Button>
                    ) : null}
                    </HStack>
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
