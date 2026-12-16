"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState, type FormEvent } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { CodeBlock } from "@astryxdesign/core/CodeBlock";
import { Divider } from "@astryxdesign/core/Divider";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { List, ListItem } from "@astryxdesign/core/List";
import { Heading, Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { api, type SessionSummary } from "@/lib/api";
import { useMe } from "@/lib/use-me";
import { describeError, Field, FormMessage } from "@/components/form";
import { SettingsSection } from "@/components/settings-section";

function Sessions() {
  const [items, setItems] = useState<SessionSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => api.sessions().then((r) => setItems(r.items), (e) => setError(describeError(e).message)), []);
  useEffect(() => void load(), [load]);

  if (error) return <FormMessage error={error} />;
  if (!items) return <Text role="status">Loading sessions…</Text>;
  return (
    <List>
      {items.map((s) => (
        <ListItem
          key={s.id}
          label={s.userAgent ?? "Unknown device"}
          description={`Last active ${new Date(s.lastSeenAt).toLocaleString()}`}
          endContent={
            s.current ? (
              <Token label="this device" size="sm" color="green" />
            ) : (
              <Button label="Sign out" variant="destructive" size="sm" clickAction={async () => { await api.revokeSession(s.id); await load(); }} />
            )
          }
        />
      ))}
    </List>
  );
}

function Mfa({ enabled, onChange }: { enabled: boolean; onChange: () => void }) {
  const [enrol, setEnrol] = useState<{ secret: string; provisioningUri: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (codes)
    return (
      <VStack gap={3}>
        <FormMessage ok="Multi-factor sign-in is on." />
        <Text weight="semibold">Save these recovery codes now. Each works once, and they will not be shown again.</Text>
        <CodeBlock code={codes.join("\n")} title="Recovery codes" />
      </VStack>
    );
  if (enabled) return <Banner status="success" title="Multi-factor sign-in is on." />;

  async function confirm(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api.confirmMfaEnrollment(String(new FormData(e.currentTarget).get("code")).trim());
      setCodes(r.recoveryCodes);
      onChange();
    } catch (err) {
      setError(describeError(err).fields.code ?? describeError(err).message);
    } finally {
      setBusy(false);
    }
  }

  if (!enrol)
    return (
      <VStack gap={3}>
        <FormMessage error={error} />
        <HStack>
          <Button
            label="Turn on multi-factor sign-in"
            variant="primary"
            clickAction={async () => setEnrol(await api.startMfaEnrollment().catch((e) => { setError(describeError(e).message); return null; }))}
          />
        </HStack>
      </VStack>
    );
  return (
    <form onSubmit={confirm} noValidate>
      <VStack gap={4}>
        <FormMessage error={error} />
        <Text>Add this account to your authenticator app, then enter the 6-digit code it shows.</Text>
        <Link href={enrol.provisioningUri}>Open in authenticator app</Link>
        <CodeBlock code={enrol.secret} title="Or enter this key by hand" />
        <FormLayout>
          <Field label="6-digit code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required />
        </FormLayout>
        <HStack>
          <Button type="submit" label="Turn on" variant="primary" isLoading={busy} />
        </HStack>
      </VStack>
    </form>
  );
}

function Security() {
  const forced = useSearchParams().get("enrol") === "1";
  const { me, loading, reload } = useMe({ required: false });
  if (loading || !me) return <Text role="status">Loading…</Text>;
  const mfaPending = me.mfaRequired && !me.mfaVerified;
  return (
    <VStack gap={6}>
      {forced && !me.mfaEnabled && (
        <Banner role="status" status="warning" title="Administrators must turn on multi-factor sign-in before continuing." />
      )}
      <SettingsSection title="Multi-factor sign-in" description="A code from an authenticator app each time you sign in.">
        <Mfa enabled={me.mfaEnabled} onChange={reload} />
      </SettingsSection>
      {!mfaPending && (
        <>
          <Divider />
          <SettingsSection title="Where you are signed in" description="Sign out of any device you do not recognise.">
            <Sessions />
          </SettingsSection>
        </>
      )}
    </VStack>
  );
}

export default function SecurityPage() {
  return (
    <VStack gap={6}>
      <Heading level={1}>Security</Heading>
      <Divider />
      <Suspense fallback={<Text>Loading…</Text>}>
        <Security />
      </Suspense>
    </VStack>
  );
}
