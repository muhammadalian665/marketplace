"use client";

import { useId, useMemo } from "react";
import { countries } from "@/lib/countries";

export function CountrySelect({ name, defaultValue, error }: { name: string; defaultValue: string | null; error?: string }) {
  const id = useId();
  const list = useMemo(() => countries(), []);
  return (
    <div>
      <label htmlFor={id}>Country</label>
      <select id={id} name={name} defaultValue={defaultValue ?? ""} aria-invalid={error ? true : undefined}>
        <option value="">Choose a country</option>
        {list.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
      </select>
      {error && <p className="field-error">{error}</p>}
    </div>
  );
}
