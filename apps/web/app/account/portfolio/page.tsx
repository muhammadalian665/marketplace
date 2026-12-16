"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Trash2 } from "lucide-react";
import { Icon } from "@astryxdesign/core/Icon";
import { AspectRatio } from "@astryxdesign/core/AspectRatio";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Center } from "@astryxdesign/core/Center";
import { Divider } from "@astryxdesign/core/Divider";
import { FileInput } from "@astryxdesign/core/FileInput";
import { Grid } from "@astryxdesign/core/Grid";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Heading, Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { api, ApiError, SETTLED, uploadImage, type PortfolioItem } from "@/lib/api";
import { useMe } from "@/lib/use-me";
import { describeError, FormMessage } from "@/components/form";

const STATUS_TEXT: Record<string, string> = {
  PENDING_UPLOAD: "Uploading…",
  PENDING_SCAN: "Processing…",
  NEEDS_REVIEW: "Being checked by our team",
  REJECTED: "Not accepted",
  RESTRICTED: "Not accepted",
  DELETED: "Removed",
};
const MAX = 20;
const MIN_FOR_REVIEW = 6;

function Caption({ item, onSave }: { item: PortfolioItem; onSave: (caption: string) => void }) {
  const [value, setValue] = useState(item.caption ?? "");
  return (
    <TextInput
      label="Caption"
      value={value}
      onChange={setValue}
      // Not in TextInputProps, but rest props reach the <input> (D-34: captions up to 300).
      {...{ maxLength: 300 }}
      onBlur={() => {
        if ((value.trim() || null) !== item.caption) onSave(value);
      }}
    />
  );
}

/** FR-PROF-03: upload, caption, reorder and delete up to 20 images (D-34). */
export default function PortfolioPage() {
  const { me } = useMe();
  const [items, setItems] = useState<PortfolioItem[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ error?: string; ok?: string }>({});

  const load = useCallback(async () => setItems((await api.portfolio()).items), []);
  useEffect(() => {
    if (me?.role === "ILLUSTRATOR") load().catch((e) => setMsg({ error: describeError(e).message }));
  }, [me, load]);

  // Poll while any image is still being processed (SDD 7.3).
  useEffect(() => {
    if (!items?.some((i) => !SETTLED.has(i.status))) return;
    const t = setTimeout(() => void load(), 2000);
    return () => clearTimeout(t);
  }, [items, load]);

  if (me && me.role !== "ILLUSTRATOR") return <Text>This page is for illustrators.</Text>;
  if (!items) return <Text role="status">Loading…</Text>;

  async function onFiles(picked: File | File[] | null) {
    const files = (Array.isArray(picked) ? picked : picked ? [picked] : []).slice(0, MAX - items!.length);
    setMsg({});
    for (const file of files) {
      setBusy(`Uploading ${file.name}…`);
      try {
        const mediaId = await uploadImage(file, "PORTFOLIO");
        await api.addPortfolioItem(mediaId);
        await load();
      } catch (err) {
        // Browser-side checks throw plain Errors with a readable message; API errors are problem details.
        const message = err instanceof ApiError ? describeError(err).message : err instanceof Error ? err.message : "Upload failed.";
        setMsg({ error: `${file.name}: ${message}` });
      }
    }
    setBusy(null);
  }

  async function move(index: number, delta: -1 | 1) {
    const order = items!.map((i) => i.id);
    const [moved] = order.splice(index, 1);
    order.splice(index + delta, 0, moved!);
    await api.reorderPortfolio(order);
    await load();
  }

  async function remove(item: PortfolioItem) {
    if (!window.confirm("Delete this image from your portfolio?")) return;
    await api.deletePortfolioItem(item.id);
    await load();
  }

  async function saveCaption(item: PortfolioItem, caption: string) {
    await api.captionPortfolioItem(item.id, caption.trim() || null);
    setMsg({ ok: "Caption saved." });
  }

  const approved = items.filter((i) => i.status === "APPROVED").length;
  return (
    <VStack gap={6}>
      <VStack gap={1}>
        <Heading level={1}>Your portfolio</Heading>
        <Text color="secondary">
          {items.length} of {MAX} images · {approved} approved.
          {approved < MIN_FOR_REVIEW && ` You need at least ${MIN_FOR_REVIEW} approved images to submit your profile for review.`}
        </Text>
        <Link href="/account/illustrator-profile">Back to profile</Link>
      </VStack>
      <FormMessage error={msg.error} ok={msg.ok} />
      <FileInput
        label="Add images"
        mode="dropzone"
        isMultiple
        accept="image/jpeg,image/png,image/webp"
        maxSize={8 * 1024 * 1024}
        description="JPEG, PNG or WebP, up to 8 MB and 6000 × 6000 pixels. Images appear after an automatic check."
        value={null}
        onChange={(files) => void onFiles(files)}
        isDisabled={!!busy || items.length >= MAX}
        isLoading={!!busy}
      />
      {busy && <Text role="status">{busy}</Text>}
      <Divider />
      <Grid columns={{ minWidth: 220, max: 4 }} gap={4} role="list" aria-label="Portfolio images in display order">
        {items.map((item, index) => (
          <Card key={item.id} padding={3} role="listitem">
            <VStack gap={3}>
              <AspectRatio ratio={4 / 3} fit="cover">
                {item.urls ? (
                  /* Plain img: CDN variants are already sized and cached (SAD 20); Astryx has no image component. */
                  <img src={item.urls.thumb} alt={item.caption ?? `Portfolio image ${index + 1}`} />
                ) : (
                  <Center>
                    <VStack gap={2} hAlign="center">
                      <Spinner />
                      <Text role="status" type="supporting" color="secondary">{STATUS_TEXT[item.status] ?? item.status}</Text>
                    </VStack>
                  </Center>
                )}
              </AspectRatio>
              <Caption item={item} onSave={(c) => void saveCaption(item, c)} />
              <HStack gap={2}>
                <Button label={`Move image ${index + 1} earlier`} size="sm" isIconOnly icon={<Icon icon={ArrowLeft} />} tooltip="Move earlier" isDisabled={index === 0} onClick={() => move(index, -1)} />
                <Button label={`Move image ${index + 1} later`} size="sm" isIconOnly icon={<Icon icon={ArrowRight} />} tooltip="Move later" isDisabled={index === items.length - 1} onClick={() => move(index, 1)} />
                <Button label={`Delete image ${index + 1}`} size="sm" variant="destructive" isIconOnly icon={<Icon icon={Trash2} />} tooltip="Delete" onClick={() => remove(item)} />
              </HStack>
            </VStack>
          </Card>
        ))}
      </Grid>
    </VStack>
  );
}
