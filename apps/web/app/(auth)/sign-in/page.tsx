"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@astryxdesign/core/Button";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { api } from "@/lib/api";
import { AuthCard } from "@/components/auth-card";
import { describeError, Field, FormMessage } from "@/components/form";

/** FR-AUTH-03: sign in; administrators and MFA users continue to the MFA step (FR-AUTH-05). */
export default function SignInPage() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const r = await api.signIn(String(f.get("email")), String(f.get("password")));
      if (r.mfaRequired) {
        // Administrators without MFA yet must enrol first.
        const me = await api.me();
        router.push(me.mfaEnabled ? "/sign-in/mfa" : "/account/security?enrol=1");
      } else {
        // D-89: a scheduled deletion is offered for cancellation on sign-in.
        router.push(r.pendingDeletion ? "/account/privacy" : "/account");
      }
      router.refresh();
    } catch (err) {
      setError(describeError(err).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard
      title="Sign in"
      subtitle="Welcome back to the Illustrated Book Marketplace"
      footer={
        <Text type="supporting" color="secondary">
          New here? <Link href="/register" type="supporting">Create an account</Link>
        </Text>
      }
    >
      <form onSubmit={onSubmit} noValidate>
        <VStack gap={4} hAlign="stretch">
          <FormMessage error={error} />
          <FormLayout>
            <Field label="Email" name="email" type="email" autoComplete="email" required />
            <Field label="Password" name="password" type="password" autoComplete="current-password" required />
          </FormLayout>
          <VStack hAlign="end">
            <Link href="/forgot-password" size="sm" color="secondary" type="supporting">Forgot your password?</Link>
          </VStack>
          <Button type="submit" label="Sign in" variant="primary" size="lg" isLoading={busy} />
        </VStack>
      </form>
    </AuthCard>
  );
}
