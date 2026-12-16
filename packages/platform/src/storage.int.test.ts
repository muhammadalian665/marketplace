import { describe, expect, it } from "vitest";
import { S3ObjectStorage } from "./storage.js";

const endpoint = process.env.SPACES_ENDPOINT;
const run = endpoint ? describe : describe.skip;

run("S3ObjectStorage (integration)", () => {
  const storage = new S3ObjectStorage({
    endpoint: endpoint ?? "", region: "us-east-1", accessKeyId: process.env.SPACES_KEY ?? "", secretAccessKey: process.env.SPACES_SECRET ?? "",
    bucketPrefix: "ibm-local-", publicBaseUrl: `${endpoint}/ibm-local-public-media`,
  });

  it("creates buckets and accepts a signed upload of exactly the declared size only", async () => {
    await storage.ensureBuckets();
    const key = `test/${Date.now()}.png`;
    const body = Buffer.from("not really a png but fine for storage");
    const url = await storage.presignPut("quarantine", key, "image/png", body.length);
    const ok = await fetch(url, { method: "PUT", body, headers: { "content-type": "image/png" } });
    expect(ok.status).toBe(200);
    expect(await storage.size("quarantine", key)).toBe(body.length);
    expect((await storage.get("quarantine", key)).equals(body)).toBe(true);

    const bigger = Buffer.concat([body, Buffer.from("extra")]);
    const refused = await fetch(await storage.presignPut("quarantine", `${key}.2`, "image/png", body.length), { method: "PUT", body: bigger, headers: { "content-type": "image/png" } });
    expect(refused.status).toBeGreaterThanOrEqual(400);
    await storage.delete("quarantine", key);
    expect(await storage.size("quarantine", key)).toBeNull();
  });

  it("keeps private buckets private and serves public-media anonymously", async () => {
    const key = `test/${Date.now()}.txt`;
    await storage.put("originals", key, Buffer.from("secret"), "text/plain");
    expect((await fetch(`${endpoint}/ibm-local-originals/${key}`)).status).toBe(403);
    expect((await fetch(await storage.presignGet("originals", key))).status).toBe(200);
    await storage.put("public-media", key, Buffer.from("hello"), "text/plain", "public, max-age=31536000, immutable");
    expect(await (await fetch(storage.publicUrl(key))).text()).toBe("hello");
  });
});
