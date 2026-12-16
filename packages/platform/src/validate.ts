import type { z } from "zod";
import { ValidationError } from "@ibm/shared";

/** Validates input with a zod schema; unknown fields are rejected by using .strict() schemas (SDD 12.2). */
export function parseInput<S extends z.ZodTypeAny>(schema: S, input: unknown): z.infer<S> {
  const r = schema.safeParse(input);
  if (r.success) return r.data;
  throw new ValidationError(
    r.error.issues.map((i) => ({ field: i.path.join(".") || "(body)", message: i.message })),
  );
}
