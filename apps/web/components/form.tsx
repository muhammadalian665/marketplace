"use client";

import { useState, type ReactNode } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { TextInput } from "@astryxdesign/core/TextInput";
import { ApiError } from "@/lib/api";

type FieldProps = {
  label: string;
  name: string;
  type?: "text" | "password" | "email" | "tel" | "url";
  autoComplete?: string;
  required?: boolean;
  defaultValue?: string;
  hint?: string;
  error?: string;
  inputMode?: "numeric" | "decimal" | "text";
  /** Native constraints, forwarded to the input element. */
  maxLength?: number;
  minLength?: number;
  pattern?: string;
};

/**
 * Labelled Astryx text input that still submits through FormData (htmlName),
 * so pages keep reading values from the form on submit (NFR-ACC-01).
 */
export function Field({ label, name, type = "text", autoComplete, required, defaultValue = "", hint, error, inputMode, ...native }: FieldProps) {
  const [value, setValue] = useState(defaultValue);
  return (
    <TextInput
      label={label}
      htmlName={name}
      type={type}
      autoComplete={autoComplete}
      isRequired={required}
      description={hint}
      inputMode={inputMode}
      value={value}
      onChange={setValue}
      status={error ? { type: "error", message: error } : undefined}
      {...native}
    />
  );
}

/** A form-level message announced to assistive technology. */
export function FormMessage({ error, ok }: { error?: string | null; ok?: ReactNode }) {
  if (error) return <Banner role="alert" status="error" title={error} />;
  if (ok) return <Banner role="status" status="success" title={ok} />;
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
