"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { Button } from "@astryxdesign/core/Button";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { VStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { api } from "@/lib/api";
import { AuthCard } from "@/components/auth-card";
import { describeError, Field, FormMessage } from "@/components/form";

/** FR-AUTH-04 step 2: set a new password; every session is signed out (SAD 14). */
function ResetForm() {
  const token = useSearchParams().get("token") ?? "";
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (f.get("newPassword") !== f.get("confirm")) {
      setFields({ confirm: "The passwords do not match." });
      return;
    }
    setBusy(true);
    setError(null);
    setFields({});
    try {
      await api.confirmPasswordReset(token, String(f.get("newPassword")));
      setDone(true);
    } catch (err) {
      const d = describeError(err);
      setError(d.fields.token ?? d.message);
      setFields(d.fields);
    } finally {
      setBusy(false);
    }
  }

  if (done)
    return (
      <VStack gap={4} hAlign="stretch">
        <FormMessage ok="Your password has been changed. You have been signed out everywhere." />
        <Button label="Sign in" variant="primary" size="lg" href="/sign-in" />
      </VStack>
    );

  return (
    <form onSubmit={onSubmit} noValidate>
      <VStack gap={4} hAlign="stretch">
        <FormMessage error={!token ? "This link is missing its token." : error} />
        <FormLayout>
          <Field label="New password" name="newPassword" type="password" autoComplete="new-password" minLength={12} required
            hint="At least 12 characters." error={fields.newPassword} />
          <Field label="Repeat new password" name="confirm" type="password" autoComplete="new-password" required error={fields.confirm} />
        </FormLayout>
        <Button type="submit" label="Set new password" variant="primary" size="lg" isLoading={busy} isDisabled={!token} />
      </VStack>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <AuthCard title="Choose a new password">
      <Suspense fallback={<Text>Loading…</Text>}>
        <ResetForm />
      </Suspense>
    </AuthCard>
  );
}
