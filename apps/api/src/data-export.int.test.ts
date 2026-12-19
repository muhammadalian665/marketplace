import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { S3ObjectStorage, storageConfigFrom } from "@ibm/platform";
import { systemClock } from "@ibm/shared";
import { DataExports, PrismaExportStore, exportFiles } from "@ibm/modules/privacy";
import { createApp } from "./app.js";
import { testConfig, testDb } from "./testing.js";
import { signedInUser } from "./testing-auth.js";

const run = process.env.DATABASE_URL ? describe : describe.skip;

run("privacy: data export (FR-PRIV-01, D-64)", () => {
  let app: NestFastifyApplication;
  const db = testDb();
  const origin = testConfig.PUBLIC_WEB_URL;

  beforeAll(async () => {
    app = await createApp({ config: testConfig, db });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });
  afterAll(async () => {
    await app.close();
    await db.$disconnect();
  });

  it("prepares a JSON export of the user's data behind an authenticated, 7-day link", async () => {
    const u = await signedInUser(app, "AUTHOR");
    const req = await app.inject({ method: "POST", url: "/api/v1/me/data-exports", headers: { origin, cookie: u.cookie } });
    expect(req.statusCode).toBe(202);
    const id = req.json().id;
    expect((await app.inject({ method: "POST", url: "/api/v1/me/data-exports", headers: { origin, cookie: u.cookie } })).statusCode).toBe(409);
    expect((await app.inject({ method: "GET", url: `/api/v1/me/data-exports/${id}`, headers: { cookie: u.cookie } })).json()).toMatchObject({ status: "PENDING", download: null });

    const exports = new DataExports(new PrismaExportStore(db), exportFiles(new S3ObjectStorage(storageConfigFrom(testConfig))), systemClock);
    expect(await exports.process()).toBeGreaterThanOrEqual(1);
    const ready = (await app.inject({ method: "GET", url: `/api/v1/me/data-exports/${id}`, headers: { cookie: u.cookie } })).json();
    expect(ready).toMatchObject({ status: "READY", download: { json: expect.stringContaining("http"), files: [] } });
    expect((new Date(ready.expiresAt).getTime() - Date.now()) / 86_400_000).toBeGreaterThan(6.9);
    const json = await (await fetch(ready.download.json)).json();
    expect(json.account).toMatchObject({ email: u.email, role: "AUTHOR" });

    const other = await signedInUser(app, "AUTHOR");
    expect((await app.inject({ method: "GET", url: `/api/v1/me/data-exports/${id}`, headers: { cookie: other.cookie } })).statusCode).toBe(404);
    await db.dataExportRequest.update({ where: { id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await app.inject({ method: "GET", url: `/api/v1/me/data-exports/${id}`, headers: { cookie: u.cookie } })).json()).toMatchObject({ status: "EXPIRED", download: null });
  });
});
