"use client";

import { useMemo } from "react";
import { countries } from "@/lib/countries";
import { SelectField } from "@/components/form";

export function CountrySelect({ name, defaultValue, error }: { name: string; defaultValue: string | null; error?: string }) {
  const options = useMemo(() => countries().map((c) => ({ value: c.code, label: c.name })), []);
  return <SelectField label="Country" name={name} options={options} defaultValue={defaultValue} placeholder="Choose a country" error={error} />;
}
