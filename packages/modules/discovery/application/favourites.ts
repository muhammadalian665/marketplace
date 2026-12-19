import { ForbiddenError, NotFoundError, uuidv7 } from "@ibm/shared";

export type FavouriteTarget = "ILLUSTRATOR" | "PROJECT";

export interface FavouriteItem {
  targetType: FavouriteTarget;
  targetId: string;
  /** Illustrator name or project title. */
  label: string;
  createdAt: Date;
}

export interface FavouritesStore {
  list(userId: string, type: FavouriteTarget): Promise<FavouriteItem[]>;
  /** Approved illustrators and published projects can be saved. */
  targetExists(type: FavouriteTarget, id: string): Promise<boolean>;
  add(id: string, userId: string, type: FavouriteTarget, targetId: string): Promise<void>;
  remove(userId: string, type: FavouriteTarget, targetId: string): Promise<void>;
}

export interface FavouriteCaller {
  userId: string;
  role: string;
}

/** FR-DISC-06: authors save illustrators; illustrators save projects. Private to the saver. */
export class Favourites {
  constructor(private readonly store: FavouritesStore) {}

  private typeFor(caller: FavouriteCaller): FavouriteTarget {
    if (caller.role === "AUTHOR") return "ILLUSTRATOR";
    if (caller.role === "ILLUSTRATOR") return "PROJECT";
    throw new ForbiddenError("Only authors and illustrators keep favourites.");
  }

  list(caller: FavouriteCaller): Promise<FavouriteItem[]> {
    return this.store.list(caller.userId, this.typeFor(caller));
  }

  async add(caller: FavouriteCaller, targetId: string): Promise<void> {
    const type = this.typeFor(caller);
    if (!(await this.store.targetExists(type, targetId))) throw new NotFoundError(type === "ILLUSTRATOR" ? "Illustrator" : "Project");
    await this.store.add(uuidv7(), caller.userId, type, targetId);
  }

  remove(caller: FavouriteCaller, targetId: string): Promise<void> {
    return this.store.remove(caller.userId, this.typeFor(caller), targetId);
  }
}
