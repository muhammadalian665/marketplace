"use client";

import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import { ApiError } from "@/lib/api";

/** Labelled input with hint and error wired for screen readers (NFR-ACC-01). */
export function Field(props: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: ReactNode; error?: string }) {
  const { label, hint, error, ...input } = props;
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      <input id={id} aria-invalid={error ? true : undefined} aria-describedby={[hintId, errorId].filter(Boolean).join(" ") || undefined} {...input} />
      {hint && <p id={hintId} className="hint">{hint}</p>}
      {error && <p id={errorId} className="field-error">{error}</p>}
    </div>
  );
}

/** A form-level message announced to assistive technology. */
export function FormMessage({ error, ok }: { error?: string | null; ok?: string | null }) {
  if (error) return <p role="alert" className="alert alert-error">{error}</p>;
  if (ok) return <p role="status" className="alert alert-ok">{ok}</p>;
  return null;
}

/** Splits an unknown error into a form message and field errors. */
export function describeError(e: unknown): { message: string; fields: Record<string, string> } {
  if (e instanceof ApiError) {
    const fields = e.fieldErrors();
    const message = Object.keys(fields).length > 0 ? "Please check the highlighted fields." : e.message;
    return { message, fields };
  }
  return { message: "Something went wrong. Please try again.", fields: {} };
}
