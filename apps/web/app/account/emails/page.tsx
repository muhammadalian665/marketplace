"use client";

import { useEffect, useState } from "react";
import { Card } from "@astryxdesign/core/Card";
import { VStack } from "@astryxdesign/core/Layout";
import { Switch } from "@astryxdesign/core/Switch";
import { Heading, Text } from "@astryxdesign/core/Text";
import { api, type EmailPreferences } from "@/lib/api";
import { describeError, FormMessage } from "@/components/form";

const OPTIONS: { key: keyof EmailPreferences; label: string; description: string }[] = [
  { key: "candidacy_updates", label: "Applications and invitations", description: "New applications, invitations and answers, and decisions on your candidacies." },
  { key: "message_emails", label: "Unread messages", description: "One email when a message has waited 15 minutes unread; no more until you read it." },
  { key: "digests", label: "Daily digest", description: "A daily summary, such as invitations that expired." },
  { key: "marketing", label: "News and announcements", description: "Occasional news about the marketplace. Off unless you switch it on." },
];

/** FR-NOTIF-03, 04: optional email categories; security and essential emails always arrive (D-40). */
export default function EmailSettingsPage() {
  const [prefs, setPrefs] = useState<EmailPreferences | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => void api.emailPreferences().then(setPrefs, (e) => setError(describeError(e).message)), []);

  async function toggle(key: keyof EmailPreferences, on: boolean) {
    setError(null);
    try {
      setPrefs(await api.updateEmailPreferences({ [key]: on }));
    } catch (e) {
      setError(describeError(e).message);
    }
  }

  if (!prefs) return error ? <FormMessage error={error} /> : <Text role="status">Loading…</Text>;
  return (
    <VStack gap={4}>
      <VStack gap={1}>
        <Heading level={1}>Emails</Heading>
        <Text color="secondary">Security emails, and news that you were selected or a selection was cancelled, always arrive.</Text>
      </VStack>
      <FormMessage error={error} />
      <Card padding={6}>
        <VStack gap={5}>
          {OPTIONS.map((o) => (
            <Switch key={o.key} label={o.label} description={o.description} value={prefs[o.key]} changeAction={(on) => toggle(o.key, on)} />
          ))}
        </VStack>
      </Card>
    </VStack>
  );
}
