"use client";

import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Selector } from "@astryxdesign/core/Selector";
import { Text } from "@astryxdesign/core/Text";
import { TextArea } from "@astryxdesign/core/TextArea";
import { api, type ReportTarget } from "@/lib/api";
import { useMe } from "@/lib/use-me";
import { describeError, FormMessage } from "@/components/form";

const REASONS = [
  { value: "inappropriate", label: "Inappropriate content" },
  { value: "harassment", label: "Harassment" },
  { value: "spam", label: "Spam or scam" },
  { value: "copyright", label: "Copyright or stolen work" },
  { value: "child_safety", label: "Child safety" },
  { value: "other", label: "Something else" },
];

/** FR-MOD-03, FR-MSG-08: report a profile, project, image or message to the moderators. */
export function ReportButton({ targetType, targetId, what }: { targetType: ReportTarget; targetId: string; what: string }) {
  const { me } = useMe({ required: false });
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string | null>(null);
  const [details, setDetails] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!me) return null;
  if (done) return <Text type="supporting" role="status">Thanks. Our moderators will look at it.</Text>;
  if (!open) return <Button label={`Report ${what}`} size="sm" variant="ghost" onClick={() => setOpen(true)}>Report</Button>;

  async function send() {
    if (!reason) return setError("Choose a reason.");
    setError(null);
    try {
      await api.report({ targetType, targetId, reason, details: details.trim() || null });
      setDone(true);
    } catch (e) {
      setError(describeError(e).message);
    }
  }

  return (
    <Card padding={4}>
      <VStack gap={3}>
        <Text weight="bold">Report {what}</Text>
        <Selector label="Reason" options={REASONS} value={reason} onChange={setReason} placeholder="Choose a reason" hasClear width={280} />
        <TextArea label="Anything we should know?" isOptional value={details} onChange={setDetails} maxLength={2000} rows={2} />
        <FormMessage error={error} />
        <HStack gap={2}>
          <Button label="Send report" variant="primary" clickAction={send} />
          <Button label="Cancel" variant="ghost" onClick={() => setOpen(false)} />
        </HStack>
      </VStack>
    </Card>
  );
}
