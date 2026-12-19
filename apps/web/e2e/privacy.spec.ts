import { expect, test } from "@playwright/test";
import { clearAuthRateLimits } from "./limits";
import { account } from "./journeys";

test.beforeEach(clearAuthRateLimits);

test("a user schedules deletion, signs back in and keeps the account (FR-PRIV-02, D-62, D-89)", async ({ page }) => {
  const email = await account(page, "author", "E2E Leaving");
  await page.goto("/account/privacy");
  page.once("dialog", (d) => void d.accept());
  await page.getByRole("button", { name: "Delete my account" }).click();
  await expect(page).toHaveURL(/sign-in/);

  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("maple-lantern-compass-3");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/account\/privacy/);
  await expect(page.getByText("Your account will be deleted on", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Keep my account" }).click();
  await expect(page.getByRole("heading", { name: "Delete your account" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Prepare my download" })).toBeVisible();
});
