"use client";

import { useMemo, useState, type FormEvent } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Divider } from "@astryxdesign/core/Divider";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Heading, Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { api } from "@/lib/api";
import { useMe } from "@/lib/use-me";
import { describeError, Field, FormMessage, SelectField } from "@/components/form";
import { SettingsSection } from "@/components/settings-section";

/** GET and PATCH /me: name and time zone; timestamps show in the user's zone (D-02). */
export default function AccountPage() {
  const { me, loading, reload } = useMe();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ error?: string; ok?: string }>({});
  const [fields, setFields] = useState<Record<string, string>>({});
  const zones = useMemo(
    () => (typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : ["UTC"]).map((z) => ({ value: z, label: z })),
    [],
  );

  if (loading || !me) return <Text role="status">Loading…</Text>;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setMsg({});
    setFields({});
    try {
      await api.updateMe({ displayName: String(f.get("displayName")), timeZone: String(f.get("timeZone")) });
      await reload();
      setMsg({ ok: "Saved." });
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
      <Heading level={1}>Your account</Heading>
      {!me.emailVerified && (
        <Banner
          role="status"
          status="warning"
          title="Please confirm your email address."
          description="Until then you can edit your profile, but not publish, apply, invite or message."
        />
      )}
      <Divider />
      <SettingsSection title="Basic information" description="Your sign-in email, and the name and time zone others see.">
        <form onSubmit={onSubmit} noValidate>
          <VStack gap={4}>
            <FormMessage error={msg.error} ok={msg.ok} />
            <HStack gap={2} vAlign="center" wrap="wrap">
              <Text weight="semibold">Email</Text>
              <Text>{me.email}</Text>
              <Token label={me.role.toLowerCase()} size="sm" color="blue" />
            </HStack>
            <FormLayout>
              <Field label="Name shown to others" name="displayName" defaultValue={me.displayName} maxLength={120} required error={fields.displayName} />
              <SelectField label="Time zone" name="timeZone" options={zones} defaultValue={me.timeZone} error={fields.timeZone} />
            </FormLayout>
            <HStack>
              <Button type="submit" label="Save" variant="primary" isLoading={busy} />
            </HStack>
          </VStack>
        </form>
      </SettingsSection>
    </VStack>
  );
}
