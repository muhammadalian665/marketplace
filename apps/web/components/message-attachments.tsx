"use client";

import { useEffect, useState } from "react";
import { FileInput } from "@astryxdesign/core/FileInput";
import { HStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { api, SETTLED, uploadImage } from "@/lib/api";

/** One attachment, fetched through a 5-minute signed link (D-37). */
export function AttachmentImage({ id, name }: { id: string; name: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => void api.attachmentUrl(id).then((r) => setUrl(r.url), () => undefined), [id]);
  if (!url) return <Text type="supporting">Loading image…</Text>;
  return (
    <Link href={url} target="_blank" aria-label={`Open ${name}`}>
      <img src={url} alt={name} width={160} />
    </Link>
  );
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Uploads up to 3 images and waits for screening; only approved images can be sent (FR-MSG-04). */
export function AttachmentPicker({ ids, onChange, disabled }: { ids: string[]; onChange: (ids: string[]) => void; disabled?: boolean }) {
  const [status, setStatus] = useState<string | null>(null);

  async function add(files: File[] | null) {
    if (!files?.length) return;
    const room = 3 - ids.length;
    const picked = files.slice(0, room);
    const ready: string[] = [];
    for (const f of picked) {
      try {
        setStatus(`Checking ${f.name}…`);
        const id = await uploadImage(f, "ATTACHMENT");
        let s = (await api.mediaStatus(id)).status;
        for (let i = 0; i < 60 && !SETTLED.has(s); i++) {
          await sleep(2000);
          s = (await api.mediaStatus(id)).status;
        }
        if (s === "APPROVED") ready.push(id);
        else setStatus(`${f.name} could not be attached (${s === "NEEDS_REVIEW" ? "waiting for a moderator" : "not allowed"}).`);
      } catch (e) {
        setStatus(e instanceof Error ? e.message : "Upload failed.");
      }
    }
    onChange([...ids, ...ready]);
    if (ready.length === picked.length) setStatus(null);
  }

  return (
    <HStack gap={3} vAlign="center" wrap="wrap">
      <FileInput
        label="Attach images"
        isMultiple
        accept="image/jpeg,image/png,image/webp"
        maxSize={5 * 1024 * 1024}
        value={null}
        onChange={(files) => void add(files === null ? null : Array.isArray(files) ? files : [files])}
        isDisabled={disabled || ids.length >= 3}
        isLoading={status?.startsWith("Checking") ?? false}
      />
      {ids.length > 0 && <Text type="supporting">{ids.length} of 3 images ready to send</Text>}
      {status && <Text type="supporting" role="status">{status}</Text>}
    </HStack>
  );
}
