"use client";

import { useEffect, useState } from "react";
import { Card } from "@astryxdesign/core/Card";
import { Grid } from "@astryxdesign/core/Grid";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Button } from "@astryxdesign/core/Button";
import { Heading, Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { api, type AdminMetrics } from "@/lib/api";
import { describeError, FormMessage } from "@/components/form";

const day = (d: Date) => d.toISOString().slice(0, 10);
const pct = (v: number | null) => (v === null ? "No data yet" : `${v}%`);

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <Card padding={5}>
      <VStack gap={1}>
        <Text type="supporting">{label}</Text>
        <Heading level={2}>{value}</Heading>
        {note && <Text type="supporting" color="secondary">{note}</Text>}
      </VStack>
    </Card>
  );
}

/** FR-ADMIN-01: every D-68 metric, computed live for the chosen period. */
export default function AdminDashboard() {
  const [from, setFrom] = useState(day(new Date(Date.now() - 29 * 86_400_000)));
  const [to, setTo] = useState(day(new Date()));
  const [m, setM] = useState<AdminMetrics | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = () => api.admin.metrics(from, to).then(setM, (e) => setError(describeError(e).message));
  useEffect(() => void load(), []);

  return (
    <VStack gap={6}>
      <Heading level={1}>Dashboard</Heading>
      <HStack gap={3} vAlign="end" wrap="wrap">
        <TextInput label="From" value={from} onChange={setFrom} placeholder="YYYY-MM-DD" width={160} />
        <TextInput label="To" value={to} onChange={setTo} placeholder="YYYY-MM-DD" width={160} />
        <Button label="Update" variant="primary" clickAction={load} />
      </HStack>
      <FormMessage error={error} />
      {m && (
        <Grid columns={{ minWidth: 240, max: 3 }} gap={4}>
          <Stat label="Approved illustrators" value={String(m.community.approvedIllustrators)} note="Target: 250 in 6 months" />
          <Stat label="Authors with a published project" value={String(m.community.authorsWithPublishedProject)} note="Target: 150 in 6 months" />
          <Stat label="New accounts in period" value={String(m.community.newUsers)} />
          <Stat label="Invited within 14 days" value={pct(m.invitationWithin14Days.share)} note={`${m.invitationWithin14Days.cohort} projects published in period`} />
          <Stat label="Median time to first application" value={m.medianHoursToFirstApplication === null ? "No data yet" : `${m.medianHoursToFirstApplication} h`} note="Target: 72 hours or less" />
          <Stat label="Matched within 60 days" value={pct(m.matchedWithin60Days.share)} note="Target: at least 40%" />
          <Stat label="Matches with two-way messages" value={pct(m.matchedWithTwoWayMessages.share)} note={`${m.matchedWithTwoWayMessages.matched} matches in period`} />
          <Stat label="Profile reviews" value={`${m.reviews.decided} decided`} note={`${m.reviews.pending} waiting${m.reviews.oldestWaitingHours !== null ? `, oldest ${m.reviews.oldestWaitingHours} h` : ""}`} />
          <Stat label="Reports" value={`${m.moderation.openReports} open`} note={`${m.moderation.reportsReceived} received in period`} />
        </Grid>
      )}
    </VStack>
  );
}
