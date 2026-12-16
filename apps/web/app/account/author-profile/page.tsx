"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Avatar } from "@astryxdesign/core/Avatar";
import { FileInput } from "@astryxdesign/core/FileInput";
import { Button } from "@astryxdesign/core/Button";
import { Divider } from "@astryxdesign/core/Divider";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Heading, Text } from "@astryxdesign/core/Text";
import { api, ApiError, SETTLED, uploadImage, type AuthorProfile } from "@/lib/api";
import { useMe } from "@/lib/use-me";
import { CountrySelect } from "@/components/country-select";
import { describeError, FormMessage, TextAreaField } from "@/components/form";
import { SettingsSection } from "@/components/settings-section";

const PHOTO_STATUS: Record<string, string> = {
  PENDING_UPLOAD: "Uploading…",
  PENDING_SCAN: "Checking your photo…",
  NEEDS_REVIEW: "Your photo is being checked by our team.",
  REJECTED: "This photo was not accepted. Please choose another.",
  RESTRICTED: "This photo was not accepted. Please choose another.",
};

/** FR-PROF-01 photo: upload an AVATAR, attach it, and show it once approved (BRULE-13). */
function Photo({ name, profile, onChange }: { name: string; profile: AuthorProfile; onChange: (p: AuthorProfile) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Poll while the photo is still being processed (SDD 7.3).
  useEffect(() => {
    if (!profile.photoStatus || SETTLED.has(profile.photoStatus)) return;
    const t = setTimeout(() => void api.authorProfile().then(onChange), 2000);
    return () => clearTimeout(t);
  }, [profile, onChange]);

  async function choose(picked: File | File[] | null) {
    const file = Array.isArray(picked) ? picked[0] : picked;
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const mediaId = await uploadImage(file, "AVATAR");
      onChange(await api.saveAuthorProfile({ bio: profile.bio, country: profile.country, photoMediaId: mediaId }));
    } catch (err) {
      setError(err instanceof ApiError ? describeError(err).message : err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      onChange(await api.saveAuthorProfile({ bio: profile.bio, country: profile.country, photoMediaId: null }));
    } catch (err) {
      setError(describeError(err).message);
    } finally {
      setBusy(false);
    }
  }

  const status = profile.photoStatus && profile.photoStatus !== "APPROVED" ? PHOTO_STATUS[profile.photoStatus] : null;
  return (
    <VStack gap={4}>
      <FormMessage error={error} />
      <HStack gap={4} vAlign="center">
        <Avatar size={96} name={name} src={profile.photoUrl ?? undefined} alt="Your profile photo" />
        {status && <Text role="status" color="secondary">{status}</Text>}
      </HStack>
      <FileInput
        label="Profile photo"
        accept="image/jpeg,image/png,image/webp"
        maxSize={8 * 1024 * 1024}
        description="JPEG, PNG or WebP, up to 8 MB. Illustrators see it next to your projects."
        value={null}
        onChange={(f) => void choose(f)}
        isLoading={busy}
        isDisabled={busy}
      />
      {profile.photoMediaId && (
        <HStack>
          <Button label="Remove photo" variant="ghost" isDisabled={busy} onClick={remove} />
        </HStack>
      )}
    </VStack>
  );
}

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
      <SettingsSection title="Photo" description="A friendly face helps illustrators get to know you.">
        <Photo name={me?.displayName ?? ""} profile={profile} onChange={setProfile} />
      </SettingsSection>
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
