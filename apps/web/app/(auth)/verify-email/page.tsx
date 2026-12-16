"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { describeError } from "@/components/form";

/** FR-AUTH-02: opened from the emailed link; the token works once, for 24 hours. */
function Verify() {
  const token = useSearchParams().get("token");
  const [state, setState] = useState<"working" | "done" | "failed">("working");
  const [message, setMessage] = useState("");
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current) return; // strict mode runs effects twice; the token is single-use
    sent.current = true;
    if (!token) {
      setState("failed");
      setMessage("This link is missing its token.");
      return;
    }
    api.verifyEmail(token).then(
      () => setState("done"),
      (e) => {
        setState("failed");
        setMessage(describeError(e).fields.token ?? describeError(e).message);
      },
    );
  }, [token]);

  if (state === "working") return <p role="status">Confirming your email…</p>;
  if (state === "done")
    return (
      <div className="stack">
        <p role="status" className="alert alert-ok">Your email is confirmed.</p>
        <p><Link className="btn btn-primary" href="/account">Continue</Link></p>
      </div>
    );
  return <p role="alert" className="alert alert-error">{message}</p>;
}

export default function VerifyEmailPage() {
  return (
    <section className="narrow stack">
      <h1>Confirm your email</h1>
      <Suspense fallback={<p>Loading…</p>}>
        <Verify />
      </Suspense>
    </section>
  );
}
