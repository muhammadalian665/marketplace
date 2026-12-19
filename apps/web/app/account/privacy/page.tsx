"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { Heading, Text } from "@astryxdesign/core/Text";
import { api } from "@/lib/api";
import { describeError, FormMessage } from "@/components/form";

type Export = Awaited<ReturnType<typeof api.exportStatus>>;

/** UC-13: download your data (FR-PRIV-01) or delete your account (FR-PRIV-02, D-62). */
export default function PrivacyPage() {
  const router = useRouter();
  const [exp, setExp] = useState<Export | null>(null);
  const [deletion, setDeletion] = useState<{ scheduledFor: string | null } | null>(null);
  const [erasure, setErasure] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    void api.deletionStatus().then(setDeletion, () => undefined);
    return () => { if (timer.current) clearInterval(timer.current); };
  }, []);

  async function startExport() {
    setError(null);
    try {
      const { id } = await api.requestExport();
      setExp(await api.exportStatus(id));
      // The worker prepares the file within a minute or two.
      timer.current = setInterval(async () => {
        const s = await api.exportStatus(id);
        setExp(s);
        if (s.status !== "PENDING" && s.status !== "PROCESSING" && timer.current) clearInterval(timer.current);
      }, 5000);
    } catch (e) {
      setError(describeError(e).message);
    }
  }

  async function deleteAccount() {
    const text = erasure
      ? "Erase your account now? This cannot be undone."
      : "Delete your account? It is deactivated now and deleted in 30 days. You can cancel by signing in before then.";
    if (!window.confirm(text)) return;
    try {
      await api.requestDeletion(erasure);
      router.replace("/sign-in");
    } catch (e) {
      setError(describeError(e).message);
    }
  }

  async function cancelDeletion() {
    try {
      await api.cancelDeletion();
      setDeletion({ scheduledFor: null });
    } catch (e) {
      setError(describeError(e).message);
    }
  }

  return (
    <VStack gap={6}>
      <Heading level={1}>Privacy</Heading>
      <FormMessage error={error} />
      {deletion?.scheduledFor && (
        <Banner
          role="alert"
          status="warning"
          title={`Your account will be deleted on ${new Date(deletion.scheduledFor).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.`}
          endContent={<Button label="Keep my account" variant="primary" clickAction={cancelDeletion} />}
        />
      )}
      <Card padding={6}>
        <VStack gap={3} hAlign="start">
          <Heading level={2}>Download your data</Heading>
          <Text>A file with your account, profile, projects, applications, messages you sent and settings, plus your original images. Links work for 7 days.</Text>
          {!exp && <Button label="Prepare my download" variant="secondary" clickAction={startExport} />}
          {exp && (exp.status === "PENDING" || exp.status === "PROCESSING") && <Text role="status">Preparing your download…</Text>}
          {exp?.download && (
            <VStack gap={1}>
              <Link href={exp.download.json}>Download my data (JSON)</Link>
              {exp.download.files.map((f) => <Link key={f.name} href={f.url}>{f.name}</Link>)}
            </VStack>
          )}
          {exp?.status === "FAILED" && <Text>Something went wrong. Please try again later.</Text>}
        </VStack>
      </Card>
      {!deletion?.scheduledFor && (
        <Card padding={6}>
          <VStack gap={3} hAlign="start">
            <Heading level={2}>Delete your account</Heading>
            <Text>
              Your profile leaves the marketplace at once. Open projects close and candidates are told; if you were selected, it counts as stepping back.
              Messages you sent stay in conversations as “Deleted user”.
            </Text>
            <CheckboxInput label="Erase now instead of waiting 30 days (cannot be cancelled)" value={erasure} onChange={setErasure} />
            <HStack gap={2}>
              <Button label="Delete my account" variant="destructive" clickAction={deleteAccount} />
            </HStack>
          </VStack>
        </Card>
      )}
    </VStack>
  );
}
