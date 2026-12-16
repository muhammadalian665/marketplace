"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { ISODateString } from "@astryxdesign/core/Calendar";
import { Button } from "@astryxdesign/core/Button";
import { CheckboxList, CheckboxListItem } from "@astryxdesign/core/CheckboxList";
import { DateInput } from "@astryxdesign/core/DateInput";
import { Divider } from "@astryxdesign/core/Divider";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { RadioList, RadioListItem } from "@astryxdesign/core/RadioList";
import { Text } from "@astryxdesign/core/Text";
import { api, CURRENCIES, toMajor, toMinor, type Currency, type Project, type ProjectInput, type ProjectVisibility, type ReferenceItem } from "@/lib/api";
import { Field, FormMessage, SelectField, TextAreaField } from "@/components/form";
import { SettingsSection } from "@/components/settings-section";

type Ref = { styles: ReferenceItem[]; genres: ReferenceItem[]; ageGroups: ReferenceItem[] };

const options = (items: ReferenceItem[]) => items.map((i) => ({ value: i.id, label: i.name }));

/**
 * The project brief form (FR-PROJ-01), used to create a draft and to edit one.
 * Text fields submit through FormData; styles, deadline and visibility live in state.
 */
export function ProjectForm({ initial, submitLabel, busy, error, fields, onSubmit }: {
  initial: Project | null;
  submitLabel: string;
  busy: boolean;
  error: string | null;
  fields: Record<string, string>;
  onSubmit: (input: ProjectInput) => void;
}) {
  const [ref, setRef] = useState<Ref | null>(null);
  const [styleIds, setStyleIds] = useState<string[]>(initial?.styleIds ?? []);
  const [deadline, setDeadline] = useState<ISODateString | undefined>((initial?.deadline as ISODateString | undefined) ?? undefined);
  const [visibility, setVisibility] = useState<ProjectVisibility>(initial?.visibility ?? "PUBLIC");
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([api.reference("styles"), api.reference("genres"), api.reference("age-groups")]).then(
      ([s, g, a]) => setRef({ styles: s.items, genres: g.items, ageGroups: a.items }),
      () => setLoadError("We could not load the lists of styles and genres. Please reload the page."),
    );
  }, []);

  if (loadError) return <FormMessage error={loadError} />;
  if (!ref) return <Text role="status">Loading…</Text>;

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const currency = String(f.get("currency")) as Currency;
    const money = (name: string) => ({ amountMinor: toMinor(String(f.get(name) ?? ""), currency) ?? -1, currency });
    const pages = Number(String(f.get("pageCount") ?? "").trim());
    onSubmit({
      title: String(f.get("title") ?? ""),
      publicSummary: String(f.get("publicSummary") ?? ""),
      brief: String(f.get("brief") ?? ""),
      ageGroupId: String(f.get("ageGroupId") ?? ""),
      genreId: String(f.get("genreId") ?? ""),
      styleIds,
      pageCount: Number.isFinite(pages) ? pages : 0,
      budgetMin: money("budgetMin"),
      budgetMax: money("budgetMax"),
      deadline: deadline ?? "",
      visibility,
    });
  }

  const err = (k: string) => fields[k];
  return (
    <form onSubmit={submit} noValidate>
      <VStack gap={6}>
        <FormMessage error={error} />

        <SettingsSection title="The story" description="Everyone sees the title and summary. The full brief is for illustrators you are talking to.">
          <FormLayout>
            <Field label="Book title" name="title" defaultValue={initial?.title ?? ""} maxLength={120} required error={err("title")} />
            <TextAreaField label="Public summary" name="publicSummary" rows={3} maxLength={500} defaultValue={initial?.publicSummary}
              hint="One or two sentences that make an illustrator curious." error={err("publicSummary")} />
            <TextAreaField label="Full brief" name="brief" rows={10} maxLength={10000} defaultValue={initial?.brief}
              hint="The characters, the setting, the mood and any must-have scenes." error={err("brief")} />
          </FormLayout>
        </SettingsSection>

        <Divider />

        <SettingsSection title="The book" description="Helps the right illustrators find you.">
          <FormLayout>
            <SelectField label="Age group" name="ageGroupId" options={options(ref.ageGroups)} defaultValue={initial?.ageGroupId} placeholder="Choose an age group" error={err("ageGroupId")} />
            <SelectField label="Genre" name="genreId" options={options(ref.genres)} defaultValue={initial?.genreId} placeholder="Choose a genre" error={err("genreId")} />
            <Field label="Pages" name="pageCount" inputMode="numeric" pattern="[0-9]*" defaultValue={initial ? String(initial.pageCount) : "32"}
              hint="Approximate; a standard picture book has 32." error={err("pageCount")} />
          </FormLayout>
          <CheckboxList label="Styles you would love" value={styleIds} onChange={setStyleIds}
            status={err("styleIds") ? { type: "error", message: err("styleIds")! } : undefined}>
            {ref.styles.map((s) => <CheckboxListItem key={s.id} value={s.id} label={s.name} />)}
          </CheckboxList>
        </SettingsSection>

        <Divider />

        <SettingsSection title="Budget" description="The total you expect to pay for the illustrations.">
          <FormLayout>
            <SelectField label="Currency" name="currency" options={CURRENCIES.map((c) => ({ value: c, label: c }))} defaultValue={initial?.budgetMin.currency ?? "GBP"} />
            <Field label="From" name="budgetMin" inputMode="decimal" defaultValue={toMajor(initial?.budgetMin ?? null)} error={err("budgetMin")} />
            <Field label="To" name="budgetMax" inputMode="decimal" defaultValue={toMajor(initial?.budgetMax ?? null)} error={err("budgetMax")} />
          </FormLayout>
        </SettingsSection>

        <Divider />

        <SettingsSection title="Delivery and visibility" description="When you need the finished illustrations, and who can find the project.">
          <FormLayout>
            <DateInput label="Delivery date" value={deadline} onChange={setDeadline}
              status={err("deadline") ? { type: "error", message: err("deadline")! } : undefined} />
            <RadioList label="Who can find it" value={visibility} onChange={(v) => setVisibility(v as ProjectVisibility)}>
              <RadioListItem value="PUBLIC" label="Public" description="Listed for illustrators to discover and apply." />
              <RadioListItem value="PRIVATE" label="Private" description="Only illustrators you invite can see it." />
            </RadioList>
          </FormLayout>
        </SettingsSection>

        <HStack hAlign="end">
          <Button type="submit" label={submitLabel} variant="primary" size="lg" isLoading={busy} />
        </HStack>
      </VStack>
    </form>
  );
}
