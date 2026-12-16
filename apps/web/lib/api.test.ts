import { describe, expect, it } from "vitest";
import { ApiError, formatMoney, request, toMinor } from "./api";

const respond = (status: number, body?: unknown, headers: Record<string, string> = {}) =>
  (async () => new Response(body === undefined ? null : JSON.stringify(body), { status, headers })) as unknown as typeof fetch;

describe("request", () => {
  it("returns JSON and the ETag", async () => {
    const r = await request<{ a: number }>("/x", {}, respond(200, { a: 1 }, { etag: '"3"' }));
    expect(r).toEqual({ data: { a: 1 }, etag: '"3"' });
  });

  it("turns problem details into ApiError with field errors", async () => {
    const problem = { type: "t", title: "Validation failed", status: 422, errors: [{ field: "email", message: "Invalid email" }] };
    const err = await request("/x", {}, respond(422, problem)).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(422);
    expect((err as ApiError).fieldErrors()).toEqual({ email: "Invalid email" });
  });

  it("handles 204 and non-JSON errors", async () => {
    expect((await request("/x", { method: "DELETE" }, respond(204))).data).toBeUndefined();
    const err = await request("/x", {}, (async () => new Response("bad gateway", { status: 502 })) as unknown as typeof fetch).catch((e: unknown) => e);
    expect((err as ApiError).status).toBe(502);
  });
});

describe("money helpers", () => {
  it("uses each currency's minor units", () => {
    expect(toMinor("2,500.50", "GBP")).toBe(250050);
    expect(toMinor("abc", "GBP")).toBeNull();
    expect(formatMoney({ amountMinor: 250050, currency: "GBP" })).toBe("£2,500.50");
    // ISO 4217 gives PKR two minor digits, although Intl displays it without decimals.
    expect(formatMoney({ amountMinor: 1500000, currency: "PKR" })).toContain("15,000");
    expect(formatMoney({ amountMinor: 1500000, currency: "PKR" })).not.toContain("1,500,000");
    expect(toMinor("15000", "PKR")).toBe(1500000);
  });
});
