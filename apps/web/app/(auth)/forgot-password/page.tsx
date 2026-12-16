"use client";

import { useState, type FormEvent } from "react";
import { api } from "@/lib/api";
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
    <section className="narrow stack">
      <h1>Reset your password</h1>
      {done ? (
        <FormMessage ok="If that email has an account, we have sent a reset link. It works for 30 minutes." />
      ) : (
        <form className="card stack" onSubmit={onSubmit} noValidate>
          <FormMessage error={error} />
          <Field label="Email" name="email" type="email" autoComplete="email" required />
          <button className="btn btn-primary" disabled={busy}>{busy ? "Sending…" : "Send reset link"}</button>
        </form>
      )}
    </section>
  );
}
