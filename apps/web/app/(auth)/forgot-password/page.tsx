"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@astryxdesign/core/Button";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { api } from "@/lib/api";
import { AuthCard } from "@/components/auth-card";
import { describeError, Field, FormMessage } from "@/components/form";

/** FR-AUTH-04 step 1. The answer is the same whether or not the email is registered (SAD 14). */
export default function ForgotPasswordPage() {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.requestPasswordReset(String(new FormData(e.currentTarget).get("email")));
      setDone(true);
    } catch (err) {
      setError(describeError(err).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard
      title="Reset your password"
      subtitle="We will email you a link to choose a new one."
      footer={
        <Text type="supporting" color="secondary">
          Remembered it? <Link href="/sign-in" type="supporting">Sign in</Link>
        </Text>
      }
    >
      {done ? (
        <FormMessage ok="If that email has an account, we have sent a reset link. It works for 30 minutes." />
      ) : (
        <form onSubmit={onSubmit} noValidate>
          <VStack gap={4} hAlign="stretch">
            <FormMessage error={error} />
            <FormLayout>
              <Field label="Email" name="email" type="email" autoComplete="email" required />
            </FormLayout>
            <Button type="submit" label="Send reset link" variant="primary" size="lg" isLoading={busy} />
          </VStack>
        </form>
      )}
    </AuthCard>
  );
}
