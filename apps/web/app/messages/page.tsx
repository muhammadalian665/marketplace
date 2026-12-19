"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { List, ListItem } from "@astryxdesign/core/List";
import { Heading, Text } from "@astryxdesign/core/Text";
import { api, type ConversationListItem } from "@/lib/api";
import { useMe } from "@/lib/use-me";
import { useMessageStream } from "@/lib/use-message-stream";
import { describeError, FormMessage } from "@/components/form";

function when(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/** UC-11: every conversation the caller takes part in, newest activity first, with private unread counts (FR-MSG-06). */
function Inbox() {
  const { me } = useMe();
  const router = useRouter();
  const candidacy = useSearchParams().get("candidacy");
  const [items, setItems] = useState<ConversationListItem[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    () => api.conversations().then((r) => { setItems(r.items); setNext(r.nextCursor); }, (e) => setError(describeError(e).message)),
    [],
  );
  useEffect(() => {
    if (me) void load();
  }, [me, load]);
  useMessageStream(() => void load());

  // Links from a project or an application open that candidacy's conversation.
  useEffect(() => {
    const target = candidacy && items?.find((c) => c.candidacyId === candidacy);
    if (target) router.replace(`/messages/${target.id}`);
  }, [candidacy, items, router]);

  async function more() {
    if (!next) return;
    const r = await api.conversations(next);
    setItems((prev) => [...(prev ?? []), ...r.items]);
    setNext(r.nextCursor);
  }

  if (!items) return <Text role="status">Loading…</Text>;

  return (
    <VStack gap={6}>
      <VStack gap={1}>
        <Heading level={1}>Messages</Heading>
        <Text color="secondary">One conversation for each project and illustrator.</Text>
      </VStack>
      <FormMessage error={error} />
      {items.length === 0 ? (
        <Card variant="yellow" padding={8}>
          <VStack gap={3} hAlign="start">
            <Heading level={2}>No conversations yet</Heading>
            <Text>
              {me?.role === "AUTHOR"
                ? "A conversation opens when you invite an illustrator or one applies to your project."
                : "A conversation opens when you apply to a project or an author invites you."}
            </Text>
          </VStack>
        </Card>
      ) : (
        <Card padding={2}>
          <List>
            {items.map((c) => (
              <ListItem
                key={c.id}
                label={
                  <HStack gap={2} vAlign="center" wrap="wrap">
                    <Link href={`/messages/${c.id}`} weight="bold">{c.otherParty.name}</Link>
                    <Text color="secondary">· {c.projectTitle}</Text>
                    {c.unreadCount > 0 && <Badge variant="pink" label={`${c.unreadCount} unread`} />}
                    {c.readOnly && <Badge label="Read-only" />}
                  </HStack>
                }
                description={c.lastMessage ? c.lastMessage.body.slice(0, 140) : "No messages yet"}
                endContent={<Text color="secondary" size="sm">{when(c.lastMessageAt)}</Text>}
              />
            ))}
          </List>
        </Card>
      )}
      {next && <Button label="Show older conversations" variant="secondary" onClick={more} />}
    </VStack>
  );
}

export default function MessagesPage() {
  return (
    <Suspense fallback={<Text role="status">Loading…</Text>}>
      <Inbox />
    </Suspense>
  );
}
