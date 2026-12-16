"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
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

/** FR-PROF-03: upload, caption, reorder and delete up to 20 images (D-34). */
export default function PortfolioPage() {
  const { me } = useMe();
  const [items, setItems] = useState<PortfolioItem[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ error?: string; ok?: string }>({});
  const fileInput = useRef<HTMLInputElement>(null);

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

  if (me && me.role !== "ILLUSTRATOR") return <p>This page is for illustrators.</p>;
  if (!items) return <p role="status">Loading…</p>;

  async function onFiles(e: ChangeEvent<HTMLInputElement>) {
    const files = [...(e.target.files ?? [])].slice(0, MAX - items!.length);
    e.target.value = "";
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
    <section className="stack">
      <h1>Your portfolio</h1>
      <p>
        {items.length} of {MAX} images · {approved} approved.
        {approved < MIN_FOR_REVIEW && ` You need at least ${MIN_FOR_REVIEW} approved images to submit your profile for review.`}{" "}
        <Link href="/account/illustrator-profile">Back to profile</Link>
      </p>
      <FormMessage error={msg.error} ok={msg.ok} />
      <div>
        <input ref={fileInput} id="files" type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={onFiles} />
        <button className="btn btn-primary" disabled={!!busy || items.length >= MAX} onClick={() => fileInput.current?.click()}>
          Add images
        </button>
        <p className="hint">JPEG, PNG or WebP, up to 8 MB and 6000 × 6000 pixels. Images appear after an automatic check.</p>
        {busy && <p role="status">{busy}</p>}
      </div>
      <ol className="grid" style={{ listStyle: "none", padding: 0 }} aria-label="Portfolio images in display order">
        {items.map((item, index) => (
          <li key={item.id} className="card stack" style={{ padding: 12 }}>
            {item.urls ? (
              /* Plain img: CDN variants are already sized and cached (SAD 20). */
              <img src={item.urls.thumb} alt={item.caption ?? `Portfolio image ${index + 1}`} width={400} height={300}
                style={{ width: "100%", height: "auto", aspectRatio: "4 / 3", objectFit: "cover", borderRadius: 6 }} />
            ) : (
              <div role="status" style={{ aspectRatio: "4 / 3", display: "grid", placeItems: "center", background: "var(--brand-soft)", borderRadius: 6 }}>
                {STATUS_TEXT[item.status] ?? item.status}
              </div>
            )}
            <label htmlFor={`cap-${item.id}`} style={{ fontWeight: 400 }}>Caption</label>
            <input id={`cap-${item.id}`} defaultValue={item.caption ?? ""} maxLength={300} onBlur={(e) => {
              if ((e.target.value.trim() || null) !== item.caption) void saveCaption(item, e.target.value);
            }} />
            <div style={{ display: "flex", gap: 6 }}>
              <button className="btn btn-secondary" disabled={index === 0} onClick={() => move(index, -1)} aria-label={`Move image ${index + 1} earlier`}>↑</button>
              <button className="btn btn-secondary" disabled={index === items.length - 1} onClick={() => move(index, 1)} aria-label={`Move image ${index + 1} later`}>↓</button>
              <button className="btn btn-danger" onClick={() => remove(item)} aria-label={`Delete image ${index + 1}`}>Delete</button>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
