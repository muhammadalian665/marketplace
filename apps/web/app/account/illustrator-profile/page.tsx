"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { CheckboxList, CheckboxListItem } from "@astryxdesign/core/CheckboxList";
import type { ISODateString } from "@astryxdesign/core/Calendar";
import { DateInput } from "@astryxdesign/core/DateInput";
import { Divider } from "@astryxdesign/core/Divider";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { List, ListItem } from "@astryxdesign/core/List";
import { Heading, Text } from "@astryxdesign/core/Text";
import { api, ApiError, CURRENCIES, toMajor, toMinor, type Currency, type IllustratorProfileWithChecklist, type ReferenceItem } from "@/lib/api";
import { useMe } from "@/lib/use-me";
import { CountrySelect } from "@/components/country-select";
import { describeError, Field, FormMessage, SelectField, TextAreaField } from "@/components/form";
import { SettingsSection } from "@/components/settings-section";

type Ref = { styles: ReferenceItem[]; genres: ReferenceItem[]; ageGroups: ReferenceItem[] };
type Profile = IllustratorProfileWithChecklist;

const MISSING_TEXT: Record<string, string> = {
  bio: "a few words about your work", country: "your country", styles: "at least one style", genres: "at least one genre",
  ageGroups: "at least one age group", price: "your 32-page price range", portfolio: "at least 6 approved portfolio images",
};

const REVIEW: Record<Profile["reviewStatus"], { status: "info" | "success" | "error"; text: string }> = {
  DRAFT: { status: "info", text: "Not yet submitted for review." },
  PENDING_REVIEW: { status: "info", text: "Waiting for review. We aim to review within 2 business days." },
  APPROVED: { status: "success", text: "Approved. You can apply to projects and be invited." },
  REJECTED: { status: "error", text: "Not approved yet. See the reason below, update your profile and resubmit." },
};

const AVAILABILITY = [
  { value: "AVAILABLE", label: "Available" },
  { value: "LIMITED", label: "Limited" },
  { value: "NOT_TAKING_WORK", label: "Not taking work" },
];

function Choices({ label, items, value, onChange, error }: { label: string; items: ReferenceItem[]; value: string[]; onChange: (v: string[]) => void; error?: string }) {
  return (
    <CheckboxList label={label} value={value} onChange={onChange} status={error ? { type: "error", message: error } : undefined}>
      {items.map((i) => <CheckboxListItem key={i.id} value={i.id} label={i.name} />)}
    </CheckboxList>
  );
}

function Check({ label, name, defaultValue }: { label: string; name: string; defaultValue: boolean }) {
  const [value, setValue] = useState(defaultValue);
  return <CheckboxInput label={label} htmlName={name} value={value} onChange={setValue} />;
}

/** The parts of the form that are not plain inputs, kept in state. */
function pick(p: Profile) {
  return { styleIds: p.styleIds, genreIds: p.genreIds, ageGroupIds: p.ageGroupIds, availableFrom: (p.availableFrom ?? undefined) as ISODateString | undefined };
}

/** FR-PROF-02 and FR-PROF-05: the illustrator's profile, prices and visibility. */
export default function IllustratorProfilePage() {
  const { me } = useMe();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [etag, setEtag] = useState<string | null>(null);
  const [ref, setRef] = useState<Ref | null>(null);
  const [choice, setChoice] = useState<ReturnType<typeof pick> | null>(null);
  const [msg, setMsg] = useState<{ error?: string; ok?: string }>({});
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [formKey, setFormKey] = useState(0);

  function show(p: Profile, tag: string | null) {
    setProfile(p);
    setEtag(tag);
    setChoice(pick(p));
  }

  useEffect(() => {
    if (me?.role !== "ILLUSTRATOR") return;
    Promise.all([api.illustratorProfile(), api.reference("styles"), api.reference("genres"), api.reference("age-groups")]).then(
      ([p, s, g, a]) => {
        show(p.data, p.etag);
        setRef({ styles: s.items, genres: g.items, ageGroups: a.items });
      },
      (e) => setMsg({ error: describeError(e).message }),
    );
  }, [me]);

  if (me && me.role !== "ILLUSTRATOR") return <Text>This page is for illustrators.</Text>;
  if (!profile || !ref || !choice) return <Text role="status">Loading…</Text>;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const currency = String(f.get("currency")) as Currency;
    const money = (field: string) => {
      const minor = toMinor(String(f.get(field) ?? ""), currency);
      return minor === null ? null : { amountMinor: minor, currency };
    };
    const books = String(f.get("booksIllustrated") ?? "").trim();
    setBusy(true);
    setMsg({});
    setFields({});
    try {
      const r = await api.saveIllustratorProfile(
        {
          bio: String(f.get("bio")) || null,
          country: String(f.get("country") ?? "") || null,
          styleIds: choice!.styleIds,
          genreIds: choice!.genreIds,
          ageGroupIds: choice!.ageGroupIds,
          priceMin32: money("priceMin"),
          priceMax32: money("priceMax"),
          perSpreadRate: money("perSpread"),
          availability: String(f.get("availability")) as Profile["availability"],
          availableFrom: choice!.availableFrom ?? null,
          booksIllustrated: books === "" ? null : Number(books),
          watermarkOptIn: f.get("watermarkOptIn") === "on",
          visibility: f.get("hidden") === "on" ? "HIDDEN" : "VISIBLE",
        },
        etag,
      );
      const fresh = await api.illustratorProfile();
      show(fresh.data, fresh.etag ?? r.etag);
      setMsg({ ok: "Profile saved." });
    } catch (err) {
      if (err instanceof ApiError && err.status === 412) {
        const fresh = await api.illustratorProfile();
        show(fresh.data, fresh.etag);
        setFormKey((k) => k + 1);
        setMsg({ error: "Your profile was changed somewhere else. We loaded the latest version; please make your changes again." });
      } else {
        const d = describeError(err);
        setMsg({ error: d.message });
        setFields(d.fields);
      }
    } finally {
      setBusy(false);
    }
  }

  async function submitForReview() {
    setBusy(true);
    setMsg({});
    try {
      await api.submitForReview();
      const fresh = await api.illustratorProfile();
      show(fresh.data, fresh.etag);
      setMsg({ ok: "Submitted. We aim to review within 2 business days." });
    } catch (err) {
      setMsg({ error: describeError(err).message });
    } finally {
      setBusy(false);
    }
  }

  const review = REVIEW[profile.reviewStatus];
  const canSubmit = profile.reviewStatus === "DRAFT" || profile.reviewStatus === "REJECTED";
  const set = (patch: Partial<ReturnType<typeof pick>>) => setChoice((c) => ({ ...c!, ...patch }));

  return (
    <VStack gap={6}>
      <Heading level={1}>Your illustrator profile</Heading>

      <SettingsSection title="Review" description="Approved illustrators can apply to projects and be invited.">
        <Banner status={review.status} title={review.text} description={profile.rejectionReason ? `Reviewer's note: ${profile.rejectionReason}` : undefined} />
        <HStack gap={4} wrap="wrap">
          <Link href="/account/portfolio">Manage your portfolio images</Link>
          {profile.reviewStatus === "APPROVED" && me && <Link href={`/illustrators/${me.userId}`}>View your public profile</Link>}
        </HStack>
        {canSubmit &&
          (profile.missingForSubmission.length > 0 ? (
            <List header={<Text weight="semibold">Before you can submit for review, add:</Text>}>
              {profile.missingForSubmission.map((m) => <ListItem key={m} label={MISSING_TEXT[m] ?? m} />)}
            </List>
          ) : (
            <HStack>
              <Button
                label={profile.reviewStatus === "REJECTED" ? "Resubmit for review" : "Submit for review"}
                variant="primary"
                isLoading={busy}
                onClick={submitForReview}
              />
            </HStack>
          ))}
      </SettingsSection>

      <Divider />

      <form key={formKey} onSubmit={onSubmit} noValidate>
        <VStack gap={6}>
          <FormMessage error={msg.error} ok={msg.ok} />

          <SettingsSection title="About your work" description="Authors read this first.">
            <FormLayout>
              <TextAreaField label="About your work" name="bio" maxLength={2000} rows={6} defaultValue={profile.bio} error={fields.bio} />
              <CountrySelect name="country" defaultValue={profile.country} error={fields.country} />
            </FormLayout>
          </SettingsSection>

          <Divider />

          <SettingsSection title="What you draw" description="Searches filter on these.">
            <Choices label="Styles" items={ref.styles} value={choice.styleIds} onChange={(v) => set({ styleIds: v })} error={fields.styleIds} />
            <Choices label="Genres" items={ref.genres} value={choice.genreIds} onChange={(v) => set({ genreIds: v })} error={fields.genreIds} />
            <Choices label="Age groups" items={ref.ageGroups} value={choice.ageGroupIds} onChange={(v) => set({ ageGroupIds: v })} error={fields.ageGroupIds} />
          </SettingsSection>

          <Divider />

          <SettingsSection title="Price" description="For a standard 32-page picture book.">
            <FormLayout>
              <SelectField label="Currency" name="currency" options={CURRENCIES.map((c) => ({ value: c, label: c }))} defaultValue={profile.priceMin32?.currency ?? "GBP"} />
              <Field label="From" name="priceMin" inputMode="decimal" defaultValue={toMajor(profile.priceMin32)} error={fields.priceMin32} />
              <Field label="To" name="priceMax" inputMode="decimal" defaultValue={toMajor(profile.priceMax32)} error={fields.priceMax32} />
              <Field label="Per-spread rate (optional)" name="perSpread" inputMode="decimal" defaultValue={toMajor(profile.perSpreadRate)}
                hint="Shown on your profile; searches filter on the 32-page price." error={fields.perSpreadRate} />
            </FormLayout>
          </SettingsSection>

          <Divider />

          <SettingsSection title="Availability" description="Whether you are taking new books.">
            <FormLayout>
              <SelectField label="Availability" name="availability" options={AVAILABILITY} defaultValue={profile.availability} />
              <DateInput
                label="Available from (optional)"
                value={choice.availableFrom}
                onChange={(v) => set({ availableFrom: v })}
                status={fields.availableFrom ? { type: "error", message: fields.availableFrom } : undefined}
              />
              <Field label="Books illustrated (optional)" name="booksIllustrated" inputMode="numeric" pattern="[0-9]*"
                defaultValue={profile.booksIllustrated == null ? "" : String(profile.booksIllustrated)}
                hint="Self-reported; it does not affect search ranking." error={fields.booksIllustrated} />
            </FormLayout>
          </SettingsSection>

          <Divider />

          <SettingsSection title="Visibility" description="How your profile and images appear to others.">
            <Check label="Add my name as a watermark on public portfolio images" name="watermarkOptIn" defaultValue={profile.watermarkOptIn} />
            <Check label="Hide my profile from search and invitations" name="hidden" defaultValue={profile.visibility === "HIDDEN"} />
          </SettingsSection>

          <HStack hAlign="end">
            <Button type="submit" label="Save profile" variant="primary" size="lg" isLoading={busy} />
          </HStack>
        </VStack>
      </form>
    </VStack>
  );
}
