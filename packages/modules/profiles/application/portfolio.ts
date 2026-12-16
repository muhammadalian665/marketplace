import { NotFoundError, RuleViolationError, uuidv7, ValidationError } from "@ibm/shared";
import { IllustratorProfile, MAX_PORTFOLIO_IMAGES } from "../domain/illustrator-profile.js";
import type { PortfolioMedia, ProfilesStore } from "./ports.js";

export interface PortfolioItemView {
  id: string;
  mediaId: string;
  position: number;
  caption: string | null;
  /** Processing state; only APPROVED images are ever shown publicly (BRULE-13). */
  status: string;
  urls: { large: string; thumb: string; watermarked: string | null } | null;
}

const UNUSABLE = new Set(["REJECTED", "DELETED", "RESTRICTED"]);

/** FR-PROF-03: upload, reorder, caption and delete up to 20 portfolio images (D-34). */
export class Portfolio {
  constructor(private readonly store: ProfilesStore, private readonly media: PortfolioMedia) {}

  async list(userId: string): Promise<PortfolioItemView[]> {
    const items = await this.store.listPortfolio(userId);
    const media = await this.media.describe(items.map((i) => i.mediaAssetId));
    return items.map((i) => {
      const m = media.get(i.mediaAssetId);
      return { id: i.id, mediaId: i.mediaAssetId, position: i.position, caption: i.caption, status: m?.status ?? "DELETED", urls: m?.urls ?? null };
    });
  }

  /** Approved images currently in the portfolio (BRULE-01, D-87). */
  async approvedCount(userId: string): Promise<number> {
    return (await this.list(userId)).filter((i) => i.status === "APPROVED").length;
  }

  async add(userId: string, mediaId: string, caption: string | null): Promise<PortfolioItemView> {
    const m = (await this.media.describe([mediaId])).get(mediaId);
    if (!m || m.ownerId !== userId) throw new NotFoundError("Media");
    if (m.purpose !== "PORTFOLIO") throw new ValidationError([{ field: "mediaId", message: "Upload this image for your portfolio." }]);
    if (UNUSABLE.has(m.status)) throw new ValidationError([{ field: "mediaId", message: "This image cannot be used." }]);

    const id = uuidv7();
    await this.store.transaction(async (s) => {
      if (!(await s.getIllustratorProfile(userId))) await s.saveIllustratorProfile(IllustratorProfile.create(userId).state, null);
      const items = await s.listPortfolio(userId);
      if (items.some((i) => i.mediaAssetId === mediaId)) throw new RuleViolationError("portfolio-duplicate", "This image is already in your portfolio.");
      if (items.length >= MAX_PORTFOLIO_IMAGES) throw new RuleViolationError("D-34", `A portfolio holds at most ${MAX_PORTFOLIO_IMAGES} images.`);
      const position = items.reduce((max, i) => Math.max(max, i.position + 1), 0);
      await s.insertPortfolioItem({ id, illustratorId: userId, mediaAssetId: mediaId, position, caption: caption?.trim() || null });
    });
    return (await this.list(userId)).find((i) => i.id === id)!;
  }

  async caption(userId: string, itemId: string, caption: string | null): Promise<void> {
    if (!(await this.store.updatePortfolioCaption(userId, itemId, caption?.trim() || null))) throw new NotFoundError("Portfolio item");
  }

  /** The new order must list exactly the illustrator's current items. */
  async reorder(userId: string, orderedIds: readonly string[]): Promise<void> {
    await this.store.transaction(async (s) => {
      const current = new Set((await s.listPortfolio(userId)).map((i) => i.id));
      if (orderedIds.length !== current.size || new Set(orderedIds).size !== orderedIds.length || orderedIds.some((id) => !current.has(id)))
        throw new ValidationError([{ field: "order", message: "List every portfolio item exactly once." }]);
      await s.setPortfolioPositions(userId, orderedIds);
    });
  }

  /** Removes the item and deletes the image from public delivery (SAD 16). */
  async remove(userId: string, itemId: string): Promise<void> {
    const removed = await this.store.transaction((s) => s.deletePortfolioItem(userId, itemId));
    if (!removed) throw new NotFoundError("Portfolio item");
    await this.media.deleteOwned(userId, removed.mediaAssetId);
  }
}
