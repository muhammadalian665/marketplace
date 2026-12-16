"use client";

import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type CSSProperties } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Divider } from "@astryxdesign/core/Divider";
import { Grid } from "@astryxdesign/core/Grid";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { Heading, Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { api, formatMoney, type Project, type ProjectInput, type ReferenceItem } from "@/lib/api";
import { describeError, FormMessage } from "@/components/form";
import { ProjectForm } from "@/components/project-form";
import { formatDate, PROJECT_STATUS, topLevelFields } from "@/lib/project-labels";

const preLine: CSSProperties = { whiteSpace: "pre-line" };

type Names = Map<string, string>;

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <VStack gap={0.5}>
      <Text type="supporting" color="secondary">{label}</Text>
      <Text weight="bold">{value}</Text>
    </VStack>
  );
}

/** A published project, read-only until versioned edits arrive (FR-PROJ-03). */
function Overview({ p, names }: { p: Project; names: Names }) {
  return (
    <VStack gap={6}>
      <Card variant="blue" padding={8}>
        <VStack gap={3}>
          <Text type="large">{p.publicSummary}</Text>
          <HStack gap={2} wrap="wrap">
            {p.styleIds.map((id) => <Token key={id} label={names.get(id) ?? "Style"} size="sm" />)}
          </HStack>
        </VStack>
      </Card>
      <Grid columns={{ minWidth: 180, max: 4 }} gap={6}>
        <Fact label="Budget" value={`${formatMoney(p.budgetMin)} to ${formatMoney(p.budgetMax)}`} />
        <Fact label="Pages" value={String(p.pageCount)} />
        <Fact label="Deliver by" value={formatDate(p.deadline)} />
        <Fact label="Age group" value={names.get(p.ageGroupId) ?? ""} />
        <Fact label="Genre" value={names.get(p.genreId) ?? ""} />
        <Fact label="Visibility" value={p.visibility === "PUBLIC" ? "Public" : "Private, by invitation"} />
      </Grid>
      <Divider />
      <VStack gap={2}>
        <Heading level={2}>The full brief</Heading>
        <Text style={preLine}>{p.brief}</Text>
      </VStack>
    </VStack>
  );
}

function ProjectView() {
  const id = String(useParams<{ id: string }>().id);
  const created = useSearchParams().get("created") === "1";
  const [p, setP] = useState<Project | null>(null);
  const [names, setNames] = useState<Names>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(created ? "Draft saved. Publish it when you are ready for illustrators to see it." : null);
  const [formError, setFormError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [formKey, setFormKey] = useState(0);

  useEffect(() => {
    api.project(id).then(setP, (e) => setError(describeError(e).message));
    Promise.all([api.reference("styles"), api.reference("genres"), api.reference("age-groups")]).then((lists) =>
      setNames(new Map(lists.flatMap((l) => l.items.map((i: ReferenceItem) => [i.id, i.name] as const)))),
    );
  }, [id]);

  if (error) return <FormMessage error={error} />;
  if (!p) return <Text role="status">Loading…</Text>;

  async function save(input: ProjectInput) {
    setBusy(true);
    setFormError(null);
    setFields({});
    setNotice(null);
    try {
      setP(await api.editProject(id, input, p!.version));
      setNotice("Changes saved.");
    } catch (err) {
      const d = describeError(err);
      if (d.message.includes("changed")) {
        setP(await api.project(id));
        setFormKey((k) => k + 1);
      }
      setFormError(d.message);
      setFields(topLevelFields(d.fields));
    } finally {
      setBusy(false);
    }
  }

  async function publish() {
    setFormError(null);
    setNotice(null);
    try {
      setP(await api.publishProject(id));
      setNotice("Published! Illustrators can now find your project.");
    } catch (err) {
      const d = describeError(err);
      setFormError(d.fields.deadline ?? d.message);
    }
  }

  const status = PROJECT_STATUS[p.status];
  return (
    <VStack gap={6}>
      <VStack gap={2}>
        <Link href="/projects">← My book projects</Link>
        <HStack gap={3} vAlign="center" wrap="wrap">
          <StackItem size="fill">
            <Heading level={1}>{p.title}</Heading>
          </StackItem>
          <Token label={status.label} color={status.color} />
        </HStack>
      </VStack>

      {notice && <FormMessage ok={notice} />}

      {p.status === "DRAFT" ? (
        <>
          <Banner
            status="info"
            title="Only you can see this draft."
            description="When you publish, illustrators can discover it (or, if private, see it through your invitations)."
            endContent={<Button label="Publish project" variant="primary" clickAction={publish} />}
          />
          <Divider />
          <ProjectForm key={formKey} initial={p} submitLabel="Save changes" busy={busy} error={formError} fields={fields} onSubmit={save} />
        </>
      ) : (
        <>
          <FormMessage error={formError} />
          <Overview p={p} names={names} />
        </>
      )}
    </VStack>
  );
}

export default function ProjectPage() {
  return (
    <Suspense fallback={<Text>Loading…</Text>}>
      <ProjectView />
    </Suspense>
  );
}
