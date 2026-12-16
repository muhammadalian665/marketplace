import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { SharpImageProcessor, sniffType } from "./sharp-image-processor.js";

const p = new SharpImageProcessor();
const solid = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: "#4a8" } });

describe("SharpImageProcessor", () => {
  it("detects real JPEG, PNG and WebP by content", async () => {
    for (const [fmt, type] of [["jpeg", "image/jpeg"], ["png", "image/png"], ["webp", "image/webp"]] as const) {
      const buf = await solid(40, 30).toFormat(fmt).toBuffer();
      expect(await p.inspect(buf)).toMatchObject({ type, width: 40, height: 30 });
    }
  });

  it("refuses GIF, SVG and a text file renamed as PNG", async () => {
    expect((await p.inspect(await solid(10, 10).gif().toBuffer())).type).toBeNull();
    expect((await p.inspect(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).type).toBeNull();
    expect(sniffType(Buffer.from("hello, I am not a png"))).toBeNull();
  });

  it("reports oversized dimensions from the header without decoding", async () => {
    const big = await solid(6001, 10).png().toBuffer();
    expect(await p.inspect(big)).toMatchObject({ type: "image/png", width: 6001 });
  });

  it("strips EXIF and produces 1600 px and 400 px WebP variants", async () => {
    const withExif = await solid(3000, 2000).jpeg().withExif({ IFD0: { Artist: "Secret Person", Copyright: "x" } }).toBuffer();
    expect((await sharp(withExif).metadata()).exif).toBeDefined();
    const [pub, thumb] = await p.variants(withExif, {});
    expect(pub).toMatchObject({ kind: "PUBLIC_1600", width: 1600, height: 1067, contentType: "image/webp" });
    expect(thumb).toMatchObject({ kind: "THUMB_400", width: 400 });
    expect((await sharp(pub!.body).metadata()).exif).toBeUndefined();
    expect(pub!.body.includes(Buffer.from("Secret Person"))).toBe(false);
  });

  it("never enlarges small images and adds a watermark variant on request (D-35)", async () => {
    const vs = await p.variants(await solid(300, 200).png().toBuffer(), { watermarkText: "Maryam K" });
    expect(vs.map((v) => [v.kind, v.width])).toEqual([["PUBLIC_1600", 300], ["THUMB_400", 300], ["WATERMARKED_1600", 300]]);
  });
});
