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

import type { CandidacyStatus } from "@/lib/api";

/** Candidacy status as people say it, with a token colour (D-71 states). */
export const CANDIDACY_STATUS: Record<CandidacyStatus, { label: string; color: "yellow" | "green" | "blue" | "gray" | "red" | "orange" }> = {
  AWAITING_RESPONSE: { label: "Invited", color: "yellow" },
  CONSIDERING: { label: "Under consideration", color: "blue" },
  SELECTED: { label: "Selected", color: "green" },
  DECLINED_BY_ILLUSTRATOR: { label: "Invitation declined", color: "gray" },
  REJECTED_BY_AUTHOR: { label: "Not selected", color: "gray" },
  WITHDRAWN_BY_ILLUSTRATOR: { label: "Withdrawn", color: "gray" },
  CLOSED_WITHOUT_RESPONSE: { label: "No response", color: "gray" },
  CLOSED_BY_SELECTION: { label: "Another illustrator chosen", color: "gray" },
  CLOSED_BY_PROJECT: { label: "Project closed", color: "gray" },
  CLOSED_BY_MODERATION: { label: "Closed", color: "gray" },
  SELECTION_CANCELLED: { label: "Selection cancelled", color: "orange" },
};
