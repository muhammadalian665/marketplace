"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { List, ListItem } from "@astryxdesign/core/List";
import { Heading, Text } from "@astryxdesign/core/Text";
import { api, type Report } from "@/lib/api";
import { describeError, FormMessage } from "@/components/form";

/** FR-MOD-03 to 05: open reports oldest first; act on the target, read a reported conversation (audited), resolve. */
export default function ReportsPage() {
  const [items, setItems] = useState<Report[] | null>(null);
  const [convo, setConvo] = useState<{ reportId: string; items: { id: string; senderName: string; body: string }[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => api.admin.reports("OPEN").then((r) => setItems(r.items), (e) => setError(describeError(e).message)), []);
  useEffect(() => void load(), [load]);

  async function run(fn: () => Promise<unknown>) {
    setError(null);
    try {
      await fn();
      await load();
    } catch (e) {
      setError(describeError(e).message);
    }
  }
  const ask = (q: string) => window.prompt(q)?.trim() || null;

  function actions(r: Report) {
    return (
      <HStack gap={2} wrap="wrap">
        {r.targetType === "MESSAGE" && (
          <Button label="Read conversation" size="sm" variant="secondary" onClick={() => run(async () => setConvo({ reportId: r.id, items: (await api.admin.reportConversation(r.id)).items }))} />
        )}
        {r.targetType === "PROJECT" && (
          <Button label="Hide project" size="sm" variant="secondary" onClick={() => { const why = ask("Reason for hiding?"); if (why) void run(() => api.admin.moderateProject(r.targetId, "HIDE", why, r.id)); }} />
        )}
        {r.targetType === "PROFILE" && (
          <Button label="Suspend account" size="sm" variant="secondary" onClick={() => { const why = ask("Reason for suspension?"); if (why) void run(() => api.admin.suspend(r.targetId, true, why, r.id)); }} />
        )}
        <Button label="Resolve" size="sm" variant="primary" onClick={() => { const o = ask("What was decided?"); if (o) void run(() => api.admin.resolveReport(r.id, "ACTIONED", o)); }} />
        <Button label="Dismiss" size="sm" variant="ghost" onClick={() => { const o = ask("Why dismiss?"); if (o) void run(() => api.admin.resolveReport(r.id, "DISMISSED", o)); }} />
      </HStack>
    );
  }

  return (
    <VStack gap={6}>
      <Heading level={1}>Reports</Heading>
      <FormMessage error={error} />
      {items && items.length === 0 && <Text>No open reports.</Text>}
      {items && items.length > 0 && (
        <Card padding={2}>
          <List>
            {items.map((r) => (
              <ListItem
                key={r.id}
                label={<HStack gap={2} vAlign="center"><Badge label={r.targetType.toLowerCase()} /><Text weight="bold">{r.targetLabel}</Text></HStack>}
                description={`${r.reason.replace("_", " ")}${r.details ? `: ${r.details}` : ""} · ${new Date(r.createdAt).toLocaleString("en-GB")}`}
                endContent={actions(r)}
              />
            ))}
          </List>
        </Card>
      )}
      {convo && (
        <Card padding={5}>
          <VStack gap={2}>
            <Heading level={2}>Reported conversation</Heading>
            <Text type="supporting">This access is recorded in the audit log.</Text>
            {convo.items.map((m) => <Text key={m.id}><Text weight="bold">{m.senderName}:</Text> {m.body}</Text>)}
            <Button label="Close" variant="ghost" onClick={() => setConvo(null)} />
          </VStack>
        </Card>
      )}
    </VStack>
  );
}
