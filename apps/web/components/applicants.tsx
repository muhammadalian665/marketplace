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

/** The author's applicants for one project: choose one (UC-07), cancel the choice (UC-08), or decline (FR-CAND-08). */
export function Applicants({ projectId, onProjectChanged }: { projectId: string; onProjectChanged?: () => void }) {
  const [items, setItems] = useState<Candidate[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => api.candidates(projectId).then((r) => setItems(r.items), (e) => setError(describeError(e).message)), [projectId]);
  useEffect(() => void load(), [load]);

  async function revoke(c: Candidate) {
    if (!c.pendingInvitation || !window.confirm(`Withdraw your invitation to ${c.illustratorName}?`)) return;
    setError(null);
    try {
      await api.revokeInvitation(c.pendingInvitation.id);
      await load();
    } catch (err) {
      setError(describeError(err).message);
    }
  }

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

  async function choose(c: Candidate) {
    const others = (items ?? []).filter((x) => x.id !== c.id && x.status === "CONSIDERING").length;
    const note = others ? ` The other ${others} applicant${others === 1 ? "" : "s"} will be told the project has its illustrator.` : "";
    if (!window.confirm(`Choose ${c.illustratorName} to illustrate this book?${note} You can cancel the choice later.`)) return;
    setError(null);
    try {
      await api.selectCandidate(c.id);
      await load();
      onProjectChanged?.();
    } catch (err) {
      setError(describeError(err).message);
    }
  }

  async function cancelChoice(c: Candidate) {
    if (!window.confirm(`Cancel choosing ${c.illustratorName}? The project opens again and earlier applicants return to consideration.`)) return;
    setError(null);
    try {
      await api.cancelSelection(c.id);
      await load();
      onProjectChanged?.();
    } catch (err) {
      setError(describeError(err).message);
    }
  }

  if (error && !items) return <FormMessage error={error} />;
  if (!items) return <Text role="status">Loading applicants…</Text>;
  const active = items.filter((c) => c.status === "CONSIDERING").length;
  const chosen = items.find((c) => c.status === "SELECTED");

  return (
    <VStack gap={3}>
      <HStack gap={2} vAlign="center">
        <Heading level={2}>Applicants and invitations</Heading>
        <Token label={`${active} under consideration`} size="sm" color="blue" />
      </HStack>
      <FormMessage error={error} />
      {chosen && (
        <Card variant="green" padding={6}>
          <HStack gap={4} vAlign="center" wrap="wrap">
            <StackItem size="fill">
              <VStack gap={1}>
                <Heading level={3}>You chose {chosen.illustratorName}</Heading>
                <Text>The other applicants were told the project has its illustrator. Agree the details together.</Text>
              </VStack>
            </StackItem>
            <Button label="Cancel selection" variant="ghost" onClick={() => cancelChoice(chosen)} />
          </HStack>
        </Card>
      )}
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
                  description={
                    <Text type="supporting">
                      {c.pendingInvitation
                        ? `Invited; answer due by ${new Date(c.pendingInvitation.expiresAt).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}.`
                        : c.message ?? (c.source === "INVITATION" ? "Joined from your invitation." : "No message.")}
                    </Text>
                  }
                  endContent={
                    <HStack gap={2}>
                      <Button label={`Message ${c.illustratorName}`} size="sm" variant="secondary" href={`/messages?candidacy=${c.id}`}>Message</Button>
                      {c.status === "CONSIDERING" ? (
                        <>
                          <Button label={`Choose ${c.illustratorName}`} size="sm" variant="primary" isDisabled={!!chosen} onClick={() => choose(c)}>Choose</Button>
                          <Button label={`Decline ${c.illustratorName}`} size="sm" variant="ghost" onClick={() => decline(c)}>Decline</Button>
                        </>
                      ) : c.pendingInvitation ? (
                        <Button label={`Revoke invitation to ${c.illustratorName}`} size="sm" variant="ghost" onClick={() => revoke(c)}>Revoke</Button>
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
