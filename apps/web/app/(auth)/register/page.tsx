"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { api } from "@/lib/api";
import { describeError, Field, FormMessage } from "@/components/form";

/** UC-01 / FR-AUTH-01: register as an Author or an Illustrator; one role per account. */
export default function RegisterPage() {
  const [role, setRole] = useState<"AUTHOR" | "ILLUSTRATOR">("AUTHOR");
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
      <section className="narrow stack">
        <h1>Check your email</h1>
        <p>We sent a link to confirm your email address. It works for 24 hours.</p>
        <p><Link href="/sign-in">Go to sign in</Link></p>
      </section>
    );

  return (
    <section className="narrow stack">
      <h1>Create your account</h1>
      <form className="card stack" onSubmit={onSubmit} noValidate>
        <FormMessage error={error} />
        <fieldset>
          <legend>I am</legend>
          <label style={{ fontWeight: 400 }}>
            <input type="radio" name="role" checked={role === "AUTHOR"} onChange={() => setRole("AUTHOR")} style={{ width: "auto" }} /> an author looking for an illustrator
          </label>
          <label style={{ fontWeight: 400 }}>
            <input type="radio" name="role" checked={role === "ILLUSTRATOR"} onChange={() => setRole("ILLUSTRATOR")} style={{ width: "auto" }} /> an illustrator
          </label>
          {fields.role && <p className="field-error">{fields.role}</p>}
        </fieldset>
        <Field label="Name shown to others" name="displayName" autoComplete="name" required maxLength={120} error={fields.displayName} />
        <Field label="Email" name="email" type="email" autoComplete="email" required error={fields.email} />
        <Field
          label="Password" name="password" type="password" autoComplete="new-password" required minLength={12}
          hint="At least 12 characters. Avoid common passwords and your email or name." error={fields.password}
        />
        <button className="btn btn-primary" disabled={busy}>{busy ? "Creating account…" : "Create account"}</button>
        <p className="hint">Already registered? <Link href="/sign-in">Sign in</Link></p>
      </form>
    </section>
  );
}
