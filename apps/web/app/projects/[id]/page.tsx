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
import { ArrowLeft } from "lucide-react";
import { Icon } from "@astryxdesign/core/Icon";
import { Heading, Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { api, formatMoney, type Project, type ProjectInput, type ProjectTeaser, type ReferenceItem } from "@/lib/api";
import { useMe } from "@/lib/use-me";
import { describeError, FormMessage } from "@/components/form";
import { ProjectForm } from "@/components/project-form";
import { ApplyPanel } from "@/components/apply-panel";
import { Applicants } from "@/components/applicants";
import { FavouriteButton } from "@/components/favourite-button";
import { ReportButton } from "@/components/report-button";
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

/**
 * A published project as the caller may see it: the owner (read-only until versioned edits,
 * FR-PROJ-03), an approved illustrator (full brief) or anyone else (teaser, FR-PROJ-04).
 */
function Overview({ p, names, cta }: { p: ProjectTeaser & { visibility?: Project["visibility"] }; names: Names; cta?: React.ReactNode }) {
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
        {p.visibility ? (
          <Fact label="Visibility" value={p.visibility === "PUBLIC" ? "Public" : "Private, by invitation"} />
        ) : (
          <Fact label="Author" value={p.authorName} />
        )}
      </Grid>
      <Divider />
      {p.brief !== undefined ? (
        <VStack gap={2}>
          <Heading level={2}>The full brief</Heading>
          <Text style={preLine}>{p.brief}</Text>
        </VStack>
      ) : (
        cta
      )}
    </VStack>
  );
}

/** What a caller who cannot read the brief is told, depending on who they are (D-12). */
function TeaserPrompt() {
  const { me } = useMe({ required: false });
  if (!me)
    return (
      <Banner status="info" title="Illustrators: sign in to read the full brief."
        description="Approved illustrators see the whole story, the mood and the must-have scenes."
        endContent={<Button label="Sign in" variant="primary" href="/sign-in" />} />
    );
  if (me.role === "ILLUSTRATOR")
    return (
      <Banner status="info" title="The full brief opens once your profile is approved."
        description="Finish your profile and portfolio, then submit it for review."
        endContent={<Button label="My profile" href="/account/illustrator-profile" />} />
    );
  return <Banner status="info" title="Only illustrators can read the full brief." />;
}

function ProjectView() {
  const id = String(useParams<{ id: string }>().id);
  const created = useSearchParams().get("created") === "1";
  const [p, setP] = useState<Project | null>(null);
  const [teaser, setTeaser] = useState<ProjectTeaser | null>(null);
  const [names, setNames] = useState<Names>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(created ? "Draft saved. Publish it when you are ready for illustrators to see it." : null);
  const [formError, setFormError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    api.project(id).then(
      (r) => (r.access === "owner" ? setP(r) : setTeaser(r as unknown as ProjectTeaser)),
      (e) => setError(describeError(e).message),
    );
    Promise.all([api.reference("styles"), api.reference("genres"), api.reference("age-groups")]).then((lists) =>
      setNames(new Map(lists.flatMap((l) => l.items.map((i: ReferenceItem) => [i.id, i.name] as const)))),
    );
  }, [id]);

  if (error) return <FormMessage error={error} />;
  if (teaser)
    return (
      <VStack gap={6}>
        <VStack gap={2}>
          <HStack gap={1} vAlign="center"><Icon icon={ArrowLeft} size="sm" color="accent" /><Link href="/projects">All projects</Link></HStack>
          <Heading level={1}>{teaser.title}</Heading>
          <Text color="secondary">A picture-book project by {teaser.authorName}</Text>
        </VStack>
        <Overview p={teaser} names={names} cta={<TeaserPrompt />} />
        <FavouriteButton targetId={teaser.id} forRole="ILLUSTRATOR" name={teaser.title} />
        <ReportButton targetType="PROJECT" targetId={teaser.id} what="this project" />
        {teaser.access === "full" && <ApplyPanel projectId={teaser.id} title={teaser.title} />}
      </VStack>
    );
  if (!p) return <Text role="status">Loading…</Text>;

  async function save(input: ProjectInput) {
    setBusy(true);
    setFormError(null);
    setFields({});
    setNotice(null);
    try {
      setP(await api.editProject(id, input, p!.version));
      setEditing(false);
      setNotice(p!.status === "DRAFT" ? "Changes saved." : "Changes saved. Candidates are told about changes to budget, dates, pages, styles, age group or genre.");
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

  /** FR-PROJ-05: OPEN closes without a match; MATCHED closes as completed (D-77). */
  async function closeProject() {
    const reason = p!.status === "MATCHED" ? "COMPLETED" : "CLOSED_WITHOUT_MATCH";
    const text = reason === "COMPLETED"
      ? "Mark this book as completed and close the project? Conversations become read-only."
      : "Close this project without choosing an illustrator? Everyone still in the running is told, and conversations become read-only.";
    if (!window.confirm(text)) return;
    setFormError(null);
    try {
      await api.closeProject(id, reason);
      setP(await api.project(id));
      setNotice(reason === "COMPLETED" ? "Congratulations! The project is closed as completed." : "The project is closed.");
    } catch (err) {
      setFormError(describeError(err).message);
    }
  }

  const status = PROJECT_STATUS[p.status];
  return (
    <VStack gap={6}>
      <VStack gap={2}>
        <HStack gap={1} vAlign="center"><Icon icon={ArrowLeft} size="sm" color="accent" /><Link href="/my-projects">My book projects</Link></HStack>
        <HStack gap={3} vAlign="center" wrap="wrap">
          <StackItem size="fill">
            <Heading level={1}>{p.title}</Heading>
          </StackItem>
          <Token label={status.label} color={status.color} />
          {(p.status === "OPEN" || p.status === "MATCHED") && (
            <Button label={p.status === "MATCHED" ? "Mark as completed" : "Close project"} variant="secondary" onClick={closeProject} />
          )}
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
          {editing ? (
            <VStack gap={3}>
              {p.status === "MATCHED" && <Text color="secondary">An illustrator is selected, so only the title, summary and brief can change (D-61).</Text>}
              <ProjectForm key={formKey} initial={p} submitLabel="Save changes" busy={busy} error={null} fields={fields} onSubmit={save} />
              <Button label="Cancel editing" variant="ghost" onClick={() => setEditing(false)} />
            </VStack>
          ) : (
            <>
              {(p.status === "OPEN" || p.status === "MATCHED") && <Button label="Edit details" variant="secondary" onClick={() => setEditing(true)} />}
              <Overview p={{ ...p, access: "owner", authorName: "" }} names={names} />
            </>
          )}
          <Divider />
          <Applicants projectId={p.id} onProjectChanged={() => void api.project(id).then((r) => setP(r))} />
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
