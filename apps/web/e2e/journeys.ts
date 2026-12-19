import { expect, type Page } from "@playwright/test";
import { markEmailVerified } from "./limits";

const password = "maple-lantern-compass-3";

export async function account(page: Page, role: "author" | "illustrator", name: string): Promise<string> {
  const email = `e2e-cand-${role}-${Date.now()}@example.com`;
  await page.goto("/register");
  if (role === "illustrator") await page.getByLabel("an illustrator", { exact: true }).check();
  await page.getByLabel("Name shown to others").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await markEmailVerified(email);
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Your account" })).toBeVisible();
  return email;
}

export async function publishedProject(authorPage: Page, baseURL: string): Promise<{ projectId: string; title: string }> {
  const [ageGroups, genres, styles] = await Promise.all(
    ["age-groups", "genres", "styles"].map(async (k) => (await (await authorPage.request.get(`/api/v1/reference/${k}`)).json()).items),
  );
  const title = `The Kite Thief ${Date.now()}`;
  const headers = { origin: baseURL };
  const created = await authorPage.request.post("/api/v1/projects", {
    headers,
    data: {
      title, publicSummary: "A crow steals every kite in town, until one girl asks why.", brief: "Thirty-two pages of wind, kites and an unlikely friendship.",
      ageGroupId: ageGroups[0].id, genreId: genres[0].id, styleIds: [styles[0].id], pageCount: 32,
      budgetMin: { amountMinor: 200000, currency: "GBP" }, budgetMax: { amountMinor: 300000, currency: "GBP" },
      deadline: new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10), visibility: "PUBLIC",
    },
  });
  expect(created.status()).toBe(201);
  const projectId = (await created.json()).id;
  expect((await authorPage.request.post(`/api/v1/projects/${projectId}/publication`, { headers })).status()).toBe(200);
  return { projectId, title };
}

