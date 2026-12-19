"use client";

import { useEffect, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { Selector } from "@astryxdesign/core/Selector";
import { Heading, Text } from "@astryxdesign/core/Text";
import { TextArea } from "@astryxdesign/core/TextArea";
import { api, type Project } from "@/lib/api";
import { useMe } from "@/lib/use-me";
import { describeError, FormMessage } from "@/components/form";

/** FR-CAND-02: a signed-in author invites this illustrator to one of their open projects. */
export function InvitePanel({ illustratorId, illustratorName }: { illustratorId: string; illustratorName: string }) {
  const { me } = useMe({ required: false });
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [opening, setOpening] = useState("");
  const [msg, setMsg] = useState<{ error?: string; ok?: string }>({});

  useEffect(() => {
    if (me?.role === "AUTHOR") api.myProjects().then((r) => setProjects(r.items.filter((p) => p.status === "OPEN")), () => setProjects([]));
  }, [me]);

  if (me?.role !== "AUTHOR" || !projects) return null;

  async function invite() {
    if (!projectId) return;
    setMsg({});
    try {
      await api.invite(projectId, illustratorId, opening.trim() || null);
      setOpening("");
      const title = projects!.find((p) => p.id === projectId)?.title ?? "your project";
      setMsg({ ok: `${illustratorName} is invited to “${title}”. They have 14 days to answer.` });
    } catch (err) {
      setMsg({ error: describeError(err).message });
    }
  }

  return (
    <Card variant="pink" padding={6}>
      <VStack gap={4}>
        <VStack gap={1}>
          <Heading level={2}>Invite {illustratorName}</Heading>
          <Text>Ask them to illustrate one of your open projects. Private projects can only be reached this way.</Text>
        </VStack>
        <FormMessage error={msg.error} ok={msg.ok} />
        {projects.length === 0 ? (
          <Text>You have no open projects yet. <Link href="/projects/new">Start a new book</Link> and publish it first.</Text>
        ) : (
          <VStack gap={3}>
          <TextArea label="Opening message" isOptional value={opening} onChange={setOpening} maxLength={5000} rows={3} description="It starts your conversation. You can write again once they reply." />
          <HStack gap={3} wrap="wrap" vAlign="end">
            <Selector label="Project" options={projects.map((p) => ({ value: p.id, label: p.title }))} value={projectId ?? undefined} onChange={(v) => setProjectId(v ?? null)} placeholder="Choose a project" width={320} />
            <Button label="Send invitation" variant="primary" isDisabled={!projectId} clickAction={invite} />
          </HStack>
          </VStack>
        )}
      </VStack>
    </Card>
  );
}
