import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { clearAuthRateLimits } from "./limits";

const password = "amber-lantern-meadow-4";

// Each test registers its own account; keep the per-IP limit from tripping mid-suite.
test.beforeEach(clearAuthRateLimits);

test("an author uploads a profile photo, sees it once approved, and removes it (FR-PROF-01)", async ({ page }) => {
  const email = `e2e-author-photo-${Date.now()}@example.com`;
  await page.goto("/register");
  await page.getByLabel("Name shown to others").fill("E2E Author");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Your account" })).toBeVisible();

  await page.goto("/account/author-profile");
  await page.locator("input[type=file]").setInputFiles(fileURLToPath(new URL("./fixtures/sample.png", import.meta.url)));

  // The photo is attached at once; the worker screens it and the page polls until the approved image appears.
  // The avatar is labelled on its outer role="img" and shows initials until then, so look for
  // the decorative <img> it renders inside once there is a photo URL.
  const photo = page.getByRole("img", { name: "Your profile photo" }).locator("img");
  await expect(page.getByRole("button", { name: "Remove photo" })).toBeVisible();
  await expect(photo).toBeVisible({ timeout: 30_000 });

  // Saving the bio keeps the photo.
  await page.getByLabel("About you").fill("I write bedtime stories about the sea.");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Profile saved." })).toBeVisible();
  await page.reload();
  await expect(photo).toBeVisible();

  await page.getByRole("button", { name: "Remove photo" }).click();
  await expect(page.getByRole("button", { name: "Remove photo" })).toBeHidden();
  await expect(photo).toBeHidden();
});
