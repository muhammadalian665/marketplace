"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { api } from "@/lib/api";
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
      <div className="stack">
        <FormMessage ok="Your password has been changed. You have been signed out everywhere." />
        <p><Link className="btn btn-primary" href="/sign-in">Sign in</Link></p>
      </div>
    );

  return (
    <form className="card stack" onSubmit={onSubmit} noValidate>
      <FormMessage error={!token ? "This link is missing its token." : error} />
      <Field label="New password" name="newPassword" type="password" autoComplete="new-password" minLength={12} required
        hint="At least 12 characters." error={fields.newPassword} />
      <Field label="Repeat new password" name="confirm" type="password" autoComplete="new-password" required error={fields.confirm} />
      <button className="btn btn-primary" disabled={busy || !token}>{busy ? "Saving…" : "Set new password"}</button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <section className="narrow stack">
      <h1>Choose a new password</h1>
      <Suspense fallback={<p>Loading…</p>}>
        <ResetForm />
      </Suspense>
    </section>
  );
}
