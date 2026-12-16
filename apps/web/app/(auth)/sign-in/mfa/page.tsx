"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@astryxdesign/core/Button";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { VStack } from "@astryxdesign/core/Layout";
import { api } from "@/lib/api";
import { AuthCard } from "@/components/auth-card";
import { describeError, Field, FormMessage } from "@/components/form";

/** FR-AUTH-05: second step with an authenticator code or a single-use recovery code. */
export default function MfaStepPage() {
  const router = useRouter();
  const [useRecovery, setUseRecovery] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const value = String(new FormData(e.currentTarget).get("code")).trim();
    setBusy(true);
    setError(null);
    try {
      await api.mfaStep(useRecovery ? { recoveryCode: value } : { code: value });
      router.push("/account");
      router.refresh();
    } catch (err) {
      setError(describeError(err).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard title="Confirm it is you" subtitle="Your account uses two-step verification.">
      <form onSubmit={onSubmit} noValidate>
        <VStack gap={4} hAlign="stretch">
          <FormMessage error={error} />
          <FormLayout>
            {useRecovery ? (
              <Field key="recovery" label="Recovery code" name="code" autoComplete="off" required hint="Each recovery code works once." />
            ) : (
              <Field key="totp" label="Code from your authenticator app" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required />
            )}
          </FormLayout>
          <Button type="submit" label="Continue" variant="primary" size="lg" isLoading={busy} />
          <Button
            label={useRecovery ? "Use authenticator code instead" : "Use a recovery code"}
            variant="ghost"
            onClick={() => setUseRecovery((v) => !v)}
          />
        </VStack>
      </form>
    </AuthCard>
  );
}
