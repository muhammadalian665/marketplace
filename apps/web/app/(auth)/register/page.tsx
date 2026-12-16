"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@astryxdesign/core/Button";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { RadioList, RadioListItem } from "@astryxdesign/core/RadioList";
import { Text } from "@astryxdesign/core/Text";
import { api } from "@/lib/api";
import { AuthCard } from "@/components/auth-card";
import { describeError, Field, FormMessage } from "@/components/form";

type Role = "AUTHOR" | "ILLUSTRATOR";

/** UC-01 / FR-AUTH-01: register as an Author or an Illustrator; one role per account. */
export default function RegisterPage() {
  const [role, setRole] = useState<Role>("AUTHOR");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    setFields({});
    try {
      await api.register({
        email: String(f.get("email")),
        password: String(f.get("password")),
        displayName: String(f.get("displayName")),
        role,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      setDone(true);
    } catch (err) {
      const d = describeError(err);
      setError(d.message);
      setFields(d.fields);
    } finally {
      setBusy(false);
    }
  }

  if (done)
    return (
      <AuthCard title="Check your email" subtitle="We sent a link to confirm your email address. It works for 24 hours.">
        <Button label="Go to sign in" variant="primary" size="lg" href="/sign-in" />
      </AuthCard>
    );

  return (
    <AuthCard
      title="Create your account"
      subtitle="Authors find illustrators; illustrators find picture-book work."
      footer={
        <Text type="supporting" color="secondary">
          Already registered? <Link href="/sign-in" type="supporting">Sign in</Link>
        </Text>
      }
    >
      <form onSubmit={onSubmit} noValidate>
        <VStack gap={4} hAlign="stretch">
          <FormMessage error={error} />
          <FormLayout>
            <RadioList
              label="I am"
              htmlName="role"
              value={role}
              onChange={(v) => setRole(v as Role)}
              status={fields.role ? { type: "error", message: fields.role } : undefined}
            >
              <RadioListItem value="AUTHOR" label="an author looking for an illustrator" />
              <RadioListItem value="ILLUSTRATOR" label="an illustrator" />
            </RadioList>
            <Field label="Name shown to others" name="displayName" autoComplete="name" required maxLength={120} error={fields.displayName} />
            <Field label="Email" name="email" type="email" autoComplete="email" required error={fields.email} />
            <Field
              label="Password" name="password" type="password" autoComplete="new-password" required minLength={12}
              hint="At least 12 characters. Avoid common passwords and your email or name." error={fields.password}
            />
          </FormLayout>
          <Button type="submit" label="Create account" variant="primary" size="lg" isLoading={busy} />
        </VStack>
      </form>
    </AuthCard>
  );
}
