import { expect, test } from "@playwright/test";
import { clearAuthRateLimits, makeAdministrator, markPendingReview } from "./limits";
import { account } from "./journeys";

test.beforeEach(clearAuthRateLimits);

test("an administrator sees the dashboard and approves an illustrator from the review queue (FR-ADMIN-01, FR-MOD-01)", async ({ browser, baseURL }) => {
  const ill = await browser.newPage({ baseURL });
  const illEmail = await account(ill, "illustrator", `E2E Pending ${Date.now()}`);
  await markPendingReview(illEmail);

  const admin = await browser.newPage({ baseURL });
  const email = await account(admin, "author", "E2E Admin");
  await makeAdministrator(email);
  await admin.goto("/admin");
  await expect(admin.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await expect(admin.getByText("Approved illustrators")).toBeVisible();

  await admin.getByRole("link", { name: "Illustrator reviews" }).first().click();
  const name = (await (await ill.request.get("/api/v1/me")).json()).displayName as string;
  await admin.getByRole("button", { name: `Approve ${name}` }).click();
  await expect(admin.getByRole("button", { name: `Approve ${name}` })).toHaveCount(0);

  await admin.getByRole("link", { name: "Users" }).first().click();
  await admin.getByRole("textbox", { name: "Name or email" }).fill(illEmail);
  await admin.keyboard.press("Enter");
  await expect(admin.getByText(illEmail, { exact: false })).toBeVisible();
  await expect(admin.getByText("review approved", { exact: false })).toBeVisible();
});
