import sharp from "sharp";
import { MAX_DIMENSION } from "../domain/media-asset.js";
import type { EncodedVariant, ImageProcessor, InspectedImage } from "../application/ports.js";

const FORMATS: Record<string, InspectedImage["type"]> = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

/** Magic-byte sniffing, independent of sharp, so a renamed file is caught before decoding. */
export function sniffType(buf: Buffer): InspectedImage["type"] {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.length >= 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  return null;
}

const LIMITS = { limitInputPixels: MAX_DIMENSION * MAX_DIMENSION, failOn: "error" as const, sequentialRead: true };

export class SharpImageProcessor implements ImageProcessor {
  /** Reads the header only: pixel dimensions are checked before any full decode (decompression bombs). */
  async inspect(file: Buffer): Promise<InspectedImage> {
    const sniffed = sniffType(file);
    if (!sniffed) return { type: null, width: 0, height: 0, bytes: file.length };
    try {
      const meta = await sharp(file, LIMITS).metadata();
      const type = FORMATS[meta.format ?? ""] ?? null;
      // The header must agree with the magic bytes; polyglots and mislabelled files are refused.
      return { type: type === sniffed ? type : null, width: meta.width ?? 0, height: meta.height ?? 0, bytes: file.length };
    } catch {
      return { type: null, width: 0, height: 0, bytes: file.length };
    }
  }

  /** Re-encodes to WebP without EXIF or other metadata (sharp drops metadata unless asked to keep it). */
  async variants(file: Buffer, opts: { watermarkText?: string }): Promise<EncodedVariant[]> {
    const make = async (kind: EncodedVariant["kind"], longest: number, quality: number, watermark?: string): Promise<EncodedVariant> => {
      let pipeline = sharp(file, LIMITS).rotate().resize({ width: longest, height: longest, fit: "inside", withoutEnlargement: true });
      if (watermark) {
        const resized = await pipeline.toBuffer({ resolveWithObject: true });
        const { width, height } = resized.info;
        const svg = Buffer.from(
          `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><text x="${width - 16}" y="${height - 16}" text-anchor="end" font-family="sans-serif" font-size="${Math.max(14, Math.round(width / 40))}" fill="white" fill-opacity="0.6" stroke="black" stroke-opacity="0.3">${escapeXml(watermark)}</text></svg>`,
        );
        pipeline = sharp(resized.data).composite([{ input: svg }]);
      }
      const out = await pipeline.webp({ quality }).toBuffer({ resolveWithObject: true });
      return { kind, body: out.data, contentType: "image/webp", width: out.info.width, height: out.info.height };
    };
    const variants = [await make("PUBLIC_1600", 1600, 82), await make("THUMB_400", 400, 78)];
    if (opts.watermarkText) variants.push(await make("WATERMARKED_1600", 1600, 82, opts.watermarkText));
    return variants;
  }
}

function escapeXml(s: string): string {
  return s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]!);
}
