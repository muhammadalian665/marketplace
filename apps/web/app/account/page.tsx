"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/use-me";
import { describeError, Field, FormMessage } from "@/components/form";

const zones = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : ["UTC"];

/** GET and PATCH /me: name and time zone; timestamps show in the user's zone (D-02). */
export default function AccountPage() {
  const { me, loading, reload } = useMe();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ error?: string; ok?: string }>({});
  const [fields, setFields] = useState<Record<string, string>>({});

  if (loading || !me) return <p role="status">Loading…</p>;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setMsg({});
    setFields({});
    try {
      await api.updateMe({ displayName: String(f.get("displayName")), timeZone: String(f.get("timeZone")) });
      await reload();
      setMsg({ ok: "Saved." });
    } catch (err) {
      const d = describeError(err);
      setMsg({ error: d.message });
      setFields(d.fields);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="stack" style={{ maxWidth: 640 }}>
      <h1>Your account</h1>
      {!me.emailVerified && (
        <p className="alert alert-error" role="status">
          Please confirm your email address. Until then you can edit your profile, but not publish, apply, invite or message.
        </p>
      )}
      <form className="card stack" onSubmit={onSubmit} noValidate>
        <FormMessage error={msg.error} ok={msg.ok} />
        <p><strong>Email:</strong> {me.email} <span className="tag">{me.role.toLowerCase()}</span></p>
        <Field label="Name shown to others" name="displayName" defaultValue={me.displayName} maxLength={120} required error={fields.displayName} />
        <div>
          <label htmlFor="tz">Time zone</label>
          <select id="tz" name="timeZone" defaultValue={me.timeZone}>
            {zones.map((z) => <option key={z} value={z}>{z}</option>)}
          </select>
          {fields.timeZone && <p className="field-error">{fields.timeZone}</p>}
        </div>
        <button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
      </form>
      <p><Link href="/account/security">Security: sessions and multi-factor sign-in</Link></p>
    </section>
  );
}
