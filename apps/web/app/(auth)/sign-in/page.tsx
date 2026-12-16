"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api } from "@/lib/api";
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
        router.push("/account");
      }
      router.refresh();
    } catch (err) {
      setError(describeError(err).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="narrow stack">
      <h1>Sign in</h1>
      <form className="card stack" onSubmit={onSubmit} noValidate>
        <FormMessage error={error} />
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <Field label="Password" name="password" type="password" autoComplete="current-password" required />
        <button className="btn btn-primary" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        <p className="hint">
          <Link href="/forgot-password">Forgot your password?</Link> · <Link href="/register">Create an account</Link>
        </p>
      </form>
    </section>
  );
}
