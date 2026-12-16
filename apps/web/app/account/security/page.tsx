"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState, type FormEvent } from "react";
import { api, type SessionSummary } from "@/lib/api";
import { useMe } from "@/lib/use-me";
import { describeError, Field, FormMessage } from "@/components/form";

function Sessions() {
  const [items, setItems] = useState<SessionSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => api.sessions().then((r) => setItems(r.items), (e) => setError(describeError(e).message)), []);
  useEffect(() => void load(), [load]);

  if (error) return <FormMessage error={error} />;
  if (!items) return <p role="status">Loading sessions…</p>;
  return (
    <ul className="stack" style={{ listStyle: "none", padding: 0 }}>
      {items.map((s) => (
        <li key={s.id} className="card" style={{ display: "flex", gap: 16, alignItems: "center" }}>
          <div style={{ flex: 1 }}>
            <strong>{s.userAgent ?? "Unknown device"}</strong> {s.current && <span className="tag">this device</span>}
            <p className="hint">Last active {new Date(s.lastSeenAt).toLocaleString()}</p>
          </div>
          {!s.current && (
            <button className="btn btn-danger" onClick={async () => { await api.revokeSession(s.id); await load(); }}>
              Sign out
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function Mfa({ enabled, onChange }: { enabled: boolean; onChange: () => void }) {
  const [enrol, setEnrol] = useState<{ secret: string; provisioningUri: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (codes)
    return (
      <div className="stack">
        <FormMessage ok="Multi-factor sign-in is on." />
        <p><strong>Save these recovery codes now.</strong> Each works once, and they will not be shown again.</p>
        <pre className="card" style={{ columns: 2 }}>{codes.join("\n")}</pre>
      </div>
    );
  if (enabled) return <p className="alert alert-ok">Multi-factor sign-in is on.</p>;

  async function confirm(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api.confirmMfaEnrollment(String(new FormData(e.currentTarget).get("code")).trim());
      setCodes(r.recoveryCodes);
      onChange();
    } catch (err) {
      setError(describeError(err).fields.code ?? describeError(err).message);
    } finally {
      setBusy(false);
    }
  }

  if (!enrol)
    return (
      <button className="btn btn-primary" onClick={async () => setEnrol(await api.startMfaEnrollment().catch((e) => { setError(describeError(e).message); return null; }))}>
        Turn on multi-factor sign-in
      </button>
    );
  return (
    <form className="card stack" onSubmit={confirm} noValidate>
      <FormMessage error={error} />
      <p>Add this account to your authenticator app, then enter the 6-digit code it shows.</p>
      <p><a href={enrol.provisioningUri}>Open in authenticator app</a></p>
      <p>Or enter this key by hand: <code style={{ wordBreak: "break-all" }}>{enrol.secret}</code></p>
      <Field label="6-digit code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required />
      <button className="btn btn-primary" disabled={busy}>{busy ? "Checking…" : "Turn on"}</button>
    </form>
  );
}

function Security() {
  const forced = useSearchParams().get("enrol") === "1";
  const { me, loading, reload } = useMe({ required: false });
  if (loading || !me) return <p role="status">Loading…</p>;
  const mfaPending = me.mfaRequired && !me.mfaVerified;
  return (
    <div className="stack">
      {forced && !me.mfaEnabled && (
        <p className="alert alert-error" role="status">Administrators must turn on multi-factor sign-in before continuing.</p>
      )}
      <h2>Multi-factor sign-in</h2>
      <Mfa enabled={me.mfaEnabled} onChange={reload} />
      {!mfaPending && (
        <>
          <h2>Where you are signed in</h2>
          <Sessions />
        </>
      )}
    </div>
  );
}

export default function SecurityPage() {
  return (
    <section className="stack" style={{ maxWidth: 720 }}>
      <h1>Security</h1>
      <Suspense fallback={<p>Loading…</p>}>
        <Security />
      </Suspense>
    </section>
  );
}
