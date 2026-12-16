import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { clearAuthRateLimits } from "./limits";

const password = "violet-kite-harbour-9";

// Each test registers its own account; keep the per-IP limit from tripping mid-suite.
test.beforeEach(clearAuthRateLimits);

test("an illustrator uploads, captions and deletes a portfolio image", async ({ page }) => {
  const email = `e2e-portfolio-${Date.now()}@example.com`;
  await page.goto("/register");
  await page.getByLabel("an illustrator", { exact: true }).check();
  await page.getByLabel("Name shown to others").fill("E2E Portfolio");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Your account" })).toBeVisible();

  await page.goto("/account/portfolio");
  await expect(page.getByText("0 of 20 images")).toBeVisible();
  await page.locator("input[type=file]").setInputFiles(fileURLToPath(new URL("./fixtures/sample.png", import.meta.url)));

  // The worker screens and publishes it; the page polls until the thumbnail appears.
  const thumb = page.getByRole("img", { name: "Portfolio image 1" });
  await expect(thumb).toBeVisible({ timeout: 30_000 });
  expect(await thumb.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(400);
  await expect(page.getByText("1 of 20 images · 1 approved")).toBeVisible();

  await page.getByLabel("Caption").fill("Blue sky study");
  await page.getByLabel("Caption").blur();
  await expect(page.getByRole("status").filter({ hasText: "Caption saved." })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("img", { name: "Blue sky study" })).toBeVisible();

  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete image 1" }).click();
  await expect(page.getByText("0 of 20 images")).toBeVisible();
});

test("the browser refuses non-image files before uploading", async ({ page }) => {
  const email = `e2e-badfile-${Date.now()}@example.com`;
  await page.goto("/register");
  await page.getByLabel("an illustrator", { exact: true }).check();
  await page.getByLabel("Name shown to others").fill("E2E Bad File");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Your account" })).toBeVisible();
  await page.goto("/account/portfolio");
  await page.locator("input[type=file]").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
  const refusal = '"notes.txt" is not an accepted file type';
  await expect(page.getByText(refusal).first()).toBeVisible();
  // Also announced to screen readers.
  await expect(page.getByRole("alert").filter({ hasText: refusal })).toHaveCount(1);
});
