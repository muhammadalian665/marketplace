"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Divider } from "@astryxdesign/core/Divider";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Heading, Text } from "@astryxdesign/core/Text";
import { api, type AuthorProfile } from "@/lib/api";
import { useMe } from "@/lib/use-me";
import { CountrySelect } from "@/components/country-select";
import { describeError, FormMessage, TextAreaField } from "@/components/form";
import { SettingsSection } from "@/components/settings-section";

/** FR-PROF-01: author profile. The display name is edited on the account page. */
export default function AuthorProfilePage() {
  const { me } = useMe();
  const [profile, setProfile] = useState<AuthorProfile | null>(null);
  const [msg, setMsg] = useState<{ error?: string; ok?: string }>({});
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (me?.role === "AUTHOR") api.authorProfile().then(setProfile, (e) => setMsg({ error: describeError(e).message }));
  }, [me]);

  if (me && me.role !== "AUTHOR") return <Text>This page is for authors.</Text>;
  if (!profile) return <Text role="status">Loading…</Text>;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setMsg({});
    setFields({});
    try {
      setProfile(await api.saveAuthorProfile({ bio: String(f.get("bio")) || null, country: String(f.get("country") ?? "") || null }));
      setMsg({ ok: "Profile saved." });
    } catch (err) {
      const d = describeError(err);
      setMsg({ error: d.message });
      setFields(d.fields);
    } finally {
      setBusy(false);
    }
  }

  return (
    <VStack gap={6}>
      <Heading level={1}>Your author profile</Heading>
      <Divider />
      <SettingsSection title="About you" description="Illustrators see this when you invite them.">
        <form onSubmit={onSubmit} noValidate>
          <VStack gap={4}>
            <FormMessage error={msg.error} ok={msg.ok} />
            <FormLayout>
              <TextAreaField label="About you" name="bio" maxLength={2000} rows={6} defaultValue={profile.bio} hint="Up to 2,000 characters." error={fields.bio} />
              <CountrySelect name="country" defaultValue={profile.country} error={fields.country} />
            </FormLayout>
            <HStack>
              <Button type="submit" label="Save profile" variant="primary" isLoading={busy} />
            </HStack>
          </VStack>
        </form>
      </SettingsSection>
    </VStack>
  );
}
