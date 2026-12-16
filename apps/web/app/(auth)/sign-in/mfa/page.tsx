"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api } from "@/lib/api";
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
    <section className="narrow stack">
      <h1>Confirm it is you</h1>
      <form className="card stack" onSubmit={onSubmit} noValidate>
        <FormMessage error={error} />
        {useRecovery ? (
          <Field key="recovery" label="Recovery code" name="code" autoComplete="off" required hint="Each recovery code works once." />
        ) : (
          <Field key="totp" label="Code from your authenticator app" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required />
        )}
        <button className="btn btn-primary" disabled={busy}>{busy ? "Checking…" : "Continue"}</button>
        <button type="button" className="btn btn-secondary" onClick={() => setUseRecovery((v) => !v)}>
          {useRecovery ? "Use authenticator code instead" : "Use a recovery code"}
        </button>
      </form>
    </section>
  );
}
