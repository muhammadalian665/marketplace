"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Divider } from "@astryxdesign/core/Divider";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { ArrowLeft } from "lucide-react";
import { Icon } from "@astryxdesign/core/Icon";
import { Heading, Text } from "@astryxdesign/core/Text";
import { api, type ProjectInput } from "@/lib/api";
import { useMe } from "@/lib/use-me";
import { describeError } from "@/components/form";
import { ProjectForm } from "@/components/project-form";
import { topLevelFields } from "@/lib/project-labels";

/** FR-PROJ-01: create a draft; it stays private to the author until published. */
export default function NewProjectPage() {
  const router = useRouter();
  const { me } = useMe();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  if (me && me.role !== "AUTHOR") return <Text>Projects are created by authors.</Text>;

  async function create(input: ProjectInput) {
    setBusy(true);
    setError(null);
    setFields({});
    try {
      const p = await api.createProject(input);
      router.push(`/projects/${p.id}?created=1`);
    } catch (err) {
      const d = describeError(err);
      setError(d.message);
      setFields(topLevelFields(d.fields));
      setBusy(false);
    }
  }

  return (
    <VStack gap={6}>
      <VStack gap={1}>
        <HStack gap={1} vAlign="center"><Icon icon={ArrowLeft} size="sm" color="accent" /><Link href="/my-projects">My book projects</Link></HStack>
        <Heading level={1}>Start a new book</Heading>
        <Text color="secondary">This is saved as a draft. Nobody else sees it until you publish.</Text>
      </VStack>
      <Divider />
      <ProjectForm initial={null} submitLabel="Save draft" busy={busy} error={error} fields={fields} onSubmit={create} />
    </VStack>
  );
}
