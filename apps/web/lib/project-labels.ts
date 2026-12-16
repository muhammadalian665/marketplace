import type { ProjectStatus } from "@/lib/api";

/** Status token text and colour for a project (D-31). */
export const PROJECT_STATUS: Record<ProjectStatus, { label: string; color: "yellow" | "green" | "blue" | "gray" }> = {
  DRAFT: { label: "Draft", color: "yellow" },
  OPEN: { label: "Open for illustrators", color: "green" },
  MATCHED: { label: "Illustrator chosen", color: "blue" },
  CLOSED: { label: "Closed", color: "gray" },
};

/** API field errors can be nested ("budgetMin.amountMinor"); forms show them on the top-level field. */
export function topLevelFields(fields: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(fields)) {
    const key = k.split(".")[0]!;
    out[key] ??= v;
  }
  return out;
}

export function formatDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}
