"use client";

import { Heart } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { api } from "@/lib/api";
import { useMe } from "@/lib/use-me";

/** FR-DISC-06: authors save illustrators, illustrators save projects. Hidden for anyone else. */
export function FavouriteButton({ targetId, forRole, name }: { targetId: string; forRole: "AUTHOR" | "ILLUSTRATOR"; name: string }) {
  const { me } = useMe({ required: false });
  const [saved, setSaved] = useState<boolean | null>(null);
  useEffect(() => {
    if (me?.role === forRole) void api.favourites().then((r) => setSaved(r.items.some((f) => f.targetId === targetId)), () => undefined);
  }, [me, forRole, targetId]);
  if (me?.role !== forRole || saved === null) return null;

  async function toggle() {
    await (saved ? api.unfavourite(targetId) : api.favourite(targetId));
    setSaved(!saved);
  }
  return (
    <Button
      label={saved ? `Remove ${name} from saved` : `Save ${name}`}
      variant={saved ? "primary" : "secondary"}
      icon={<Icon icon={Heart} />}
      clickAction={toggle}
    >
      {saved ? "Saved" : "Save"}
    </Button>
  );
}
