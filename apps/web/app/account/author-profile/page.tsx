"use client";

import { useEffect, useState, type FormEvent } from "react";
import { api, type AuthorProfile } from "@/lib/api";
import { useMe } from "@/lib/use-me";
import { CountrySelect } from "@/components/country-select";
import { describeError, FormMessage } from "@/components/form";

/** FR-PROF-01: author profile. The display name is edited on the account page. */
export default function AuthorProfilePage() {
  const { me } = useMe();
  const [profile, setProfile] = useState<AuthorProfile | null>(null);
  const [msg, setMsg] = useState<{ error?: string; ok?: string }>({});
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (me?.role === "AUTHOR") api.authorProfile().then(setProfile, (e) => setMsg({ error: describeError(e).message }));
  }, [me]);

  if (me && me.role !== "AUTHOR") return <p>This page is for authors.</p>;
  if (!profile) return <p role="status">Loading…</p>;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setMsg({});
    setFields({});
    try {
      setProfile(await api.saveAuthorProfile({ bio: String(f.get("bio")) || null, country: String(f.get("country")) || null }));
      setMsg({ ok: "Profile saved." });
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
      <h1>Your author profile</h1>
      <form className="card stack" onSubmit={onSubmit} noValidate>
        <FormMessage error={msg.error} ok={msg.ok} />
        <div>
          <label htmlFor="bio">About you</label>
          <textarea id="bio" name="bio" maxLength={2000} defaultValue={profile.bio ?? ""} />
          <p className="hint">Up to 2,000 characters. Illustrators see this when you invite them.</p>
        </div>
        <CountrySelect name="country" defaultValue={profile.country} error={fields.country} />
        <button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save profile"}</button>
      </form>
    </section>
  );
}
