"use client";

import { useEffect, useState } from "react";
import { Badge } from "@astryxdesign/core/Badge";
import { Card } from "@astryxdesign/core/Card";
import { VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { List, ListItem } from "@astryxdesign/core/List";
import { Heading, Text } from "@astryxdesign/core/Text";
import { api, type AppNotification } from "@/lib/api";
import { useMe } from "@/lib/use-me";
import { describeError, FormMessage } from "@/components/form";

/** FR-NOTIF-05: in-app notifications; opening the page marks them read. */
export default function NotificationsPage() {
  const { me } = useMe();
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!me) return;
    api.notifications().then(
      (r) => {
        setItems(r.items);
        if (r.unread > 0) void api.readNotifications().catch(() => undefined);
      },
      (e) => setError(describeError(e).message),
    );
  }, [me]);

  if (!items) return error ? <FormMessage error={error} /> : <Text role="status">Loading…</Text>;

  return (
    <VStack gap={6}>
      <VStack gap={1}>
        <Heading level={1}>Notifications</Heading>
        <Text color="secondary">
          What happened on your projects and applications. Choose which emails you get in <Link href="/account/emails">email settings</Link>.
        </Text>
      </VStack>
      {items.length === 0 ? (
        <Card variant="yellow" padding={8}>
          <Text>Nothing yet. We will let you know when something happens.</Text>
        </Card>
      ) : (
        <Card padding={2}>
          <List>
            {items.map((n) => (
              <ListItem
                key={n.id}
                label={<Link href={n.link} weight={n.readAt ? undefined : "bold"}>{n.title}</Link>}
                description={new Date(n.createdAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                endContent={n.readAt ? undefined : <Badge variant="pink" label="New" />}
              />
            ))}
          </List>
        </Card>
      )}
    </VStack>
  );
}
