import { IllegalTransitionError, NotFoundError, RuleViolationError, uuidv7 } from "@ibm/shared";
import type { Candidacy } from "./candidacy.js";

/**
 * What candidacy rules need from a project. Defined here so the candidacy domain
 * depends on nothing outside itself (SDD section 2, rule 1); the Projects module's
 * Project aggregate satisfies it, and the application layer passes it in.
 */
export interface ProjectForSelection {
  readonly state: { readonly id: string };
  markMatched(): void;
  reopenAfterSelectionCancelled(): void;
}

export interface ProjectForClosure {
  close(reason: ProjectCloseReason): void;
}

export type ProjectCloseReason = "COMPLETED" | "CLOSED_WITHOUT_MATCH" | "ACCOUNT_DELETED" | "REMOVED_BY_MODERATION";

export type SelectionCancelActor = "AUTHOR" | "ILLUSTRATOR" | "MODERATION";

/** Selection record: selection and cancellation facts live here only (D-71). */
export interface SelectionState {
  id: string;
  projectId: string;
  candidacyId: string;
  selectedAt: Date;
  cancelledAt: Date | null;
  cancelledBy: SelectionCancelActor | null;
}

/**
 * UC-07 domain logic. The application service runs this inside one transaction
 * with the project row locked (D-80, ADR-017).
 */
export function selectIllustrator(project: ProjectForSelection, candidacies: Candidacy[], candidacyId: string, now: Date): SelectionState {
  const target = candidacies.find((c) => c.state.id === candidacyId && c.state.projectId === project.state.id);
  if (!target) throw new NotFoundError("Candidacy");
  if (candidacies.some((c) => c.state.status === "SELECTED"))
    throw new RuleViolationError("BRULE-04", "The project already has a selected illustrator.");
  // Validate everything before mutating, so a refused selection changes nothing (UC-07 A2).
  if (target.state.status !== "CONSIDERING")
    throw new IllegalTransitionError("Candidacy", target.state.status, "be selected");
  project.markMatched();
  target.select(now);
  for (const c of candidacies) {
    if (c !== target && (c.state.status === "CONSIDERING" || c.state.status === "AWAITING_RESPONSE")) c.closeBySelection(now);
  }
  return { id: uuidv7(now.getTime()), projectId: project.state.id, candidacyId, selectedAt: now, cancelledAt: null, cancelledBy: null };
}

/** UC-08: cancel a selection and reopen eligible runner-ups (D-10, D-29). Returns reopened candidacy ids. */
export function cancelSelection(
  project: ProjectForSelection,
  candidacies: Candidacy[],
  selection: SelectionState,
  actor: SelectionCancelActor,
  now: Date,
): string[] {
  if (selection.cancelledAt) throw new RuleViolationError("BRULE-04", "Selection is already cancelled.");
  const selected = candidacies.find((c) => c.state.id === selection.candidacyId);
  if (!selected) throw new NotFoundError("Candidacy");
  selected.cancelSelection(actor, now);
  selection.cancelledAt = now;
  selection.cancelledBy = actor;
  project.reopenAfterSelectionCancelled();
  return candidacies.filter((c) => c.reopenAfterSelectionCancelled(now)).map((c) => c.state.id);
}

/** Close a project and cascade to candidacies (D-77, D-85, A2). */
export function closeProjectWithCandidacies(
  project: ProjectForClosure,
  candidacies: Candidacy[],
  reason: ProjectCloseReason,
  now: Date,
): void {
  project.close(reason);
  for (const c of candidacies) c.closeByProject(now);
}
