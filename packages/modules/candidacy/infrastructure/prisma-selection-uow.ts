import { Prisma, type PrismaClient } from "@ibm/db";
import { writeOutbox } from "@ibm/platform";
import { RuleViolationError, StaleVersionError } from "@ibm/shared";
import { lockProjectRow, Project, saveProjectRow } from "../../projects/index.js";
import { Candidacy } from "../domain/candidacy.js";
import type { SelectionState } from "../domain/selection.js";
import type { SelectionContext, SelectionUnitOfWork } from "../application/ports.js";
import { candidacySelect, toCandidacyRecord, writeCandidacyHistory } from "./prisma-candidacy-store.js";

/**
 * Selection and cancellation in one transaction with the project row locked (D-80, ADR-017).
 * The Projects facade locks and writes its own row; this module writes candidacies and the
 * selection. The partial unique indexes (one SELECTED candidacy, one active selection per
 * project) back the lock up if anything ever bypasses it.
 */
export class PrismaSelectionUnitOfWork implements SelectionUnitOfWork {
  constructor(private readonly db: PrismaClient) {}

  async run<T>(projectId: string, fn: (ctx: SelectionContext) => Promise<T>): Promise<T | null> {
    try {
      return await this.db.$transaction(async (tx) => {
        const record = await lockProjectRow(tx, projectId);
        if (!record) return null;
        const project = Project.restore({
          id: record.id, authorId: record.authorId, status: record.status, visibility: record.visibility,
          moderationStatus: record.moderationStatus, budgetMin: record.budgetMin, budgetMax: record.budgetMax,
          pageCount: record.pageCount, deadline: record.deadline, closeReason: record.closeReason, version: record.version,
        });
        const rows = (await tx.candidacy.findMany({ where: { projectId }, select: candidacySelect })).map(toCandidacyRecord);
        const candidacies = rows.map((r) => Candidacy.restore(r.state));
        const versions = new Map(rows.map((r) => [r.state.id, r.state.version]));
        const active = await tx.selection.findFirst({ where: { projectId, cancelledAt: null } });
        const activeSelection: SelectionState | null = active
          ? { id: active.id, projectId: active.projectId, candidacyId: active.candidacyId, selectedAt: active.selectedAt, cancelledAt: active.cancelledAt, cancelledBy: active.cancelledBy }
          : null;

        const ctx: SelectionContext = {
          project: {
            get state() {
              return project.state;
            },
            authorId: record.authorId,
            title: record.title,
            markMatched: () => project.markMatched(),
            reopenAfterSelectionCancelled: () => project.reopenAfterSelectionCancelled(),
          },
          candidacies,
          activeSelection,
          commit: async ({ selection, actorUserId, events }) => {
            const p = project.state;
            const saved = await saveProjectRow(tx, { ...record, status: p.status, version: p.version, updatedAt: new Date() }, record.version, []);
            if (!saved) throw new StaleVersionError();
            for (const c of candidacies) {
              const s = c.state;
              const was = versions.get(s.id)!;
              if (s.version === was) continue;
              const r = await tx.candidacy.updateMany({ where: { id: s.id, version: was }, data: { status: s.status, closedFromStatus: s.closedFromStatus, version: s.version } });
              if (r.count !== 1) throw new StaleVersionError();
              for (const i of s.invitations) {
                await tx.invitation.updateMany({ where: { id: i.id, candidacyId: s.id }, data: { status: i.status, respondedAt: i.respondedAt } });
              }
              await writeCandidacyHistory(tx, s.id, c.pullTransitions(), actorUserId, []);
            }
            await tx.selection.upsert({
              where: { id: selection.id },
              create: { id: selection.id, projectId: selection.projectId, candidacyId: selection.candidacyId, selectedAt: selection.selectedAt },
              update: { cancelledAt: selection.cancelledAt, cancelledBy: selection.cancelledBy },
            });
            if (events.length) await writeOutbox(tx, events.map((e) => ({ ...e, aggregateType: "candidacy" })));
          },
        };
        return fn(ctx);
      });
    } catch (e) {
      // A concurrent selection reached the unique indexes first (D-80).
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")
        throw new RuleViolationError("BRULE-04", "The project already has a selected illustrator.");
      throw e;
    }
  }
}
