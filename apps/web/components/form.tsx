"use client";

import { useState, type ReactNode } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Selector } from "@astryxdesign/core/Selector";
import { TextArea } from "@astryxdesign/core/TextArea";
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

/** Astryx Selector that submits through FormData; long lists get a search box. */
export function SelectField({ label, name, options, defaultValue, placeholder, hint, error, isLabelHidden }: {
  label: string;
  name: string;
  options: { value: string; label: string }[];
  defaultValue?: string | null;
  placeholder?: string;
  hint?: string;
  error?: string;
  isLabelHidden?: boolean;
}) {
  const [value, setValue] = useState<string | undefined>(defaultValue || undefined);
  return (
    <Selector
      label={label}
      htmlName={name}
      options={options}
      value={value}
      onChange={(v) => setValue(v ?? undefined)}
      placeholder={placeholder}
      description={hint}
      isLabelHidden={isLabelHidden}
      hasSearch={options.length > 12}
      status={error ? { type: "error", message: error } : undefined}
    />
  );
}

/** Astryx TextArea that submits through FormData. */
export function TextAreaField({ label, name, defaultValue, hint, error, maxLength, rows }: {
  label: string;
  name: string;
  defaultValue?: string | null;
  hint?: string;
  error?: string;
  maxLength?: number;
  rows?: number;
}) {
  const [value, setValue] = useState(defaultValue ?? "");
  return (
    <TextArea
      label={label}
      htmlName={name}
      value={value}
      onChange={setValue}
      description={hint}
      maxLength={maxLength}
      rows={rows}
      status={error ? { type: "error", message: error } : undefined}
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
