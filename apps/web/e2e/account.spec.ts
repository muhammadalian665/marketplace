import { expect, test } from "@playwright/test";
import { clearAuthRateLimits } from "./limits";
import AxeBuilder from "@axe-core/playwright";

const password = "violet-kite-harbour-9";

async function register(page: import("@playwright/test").Page, role: "author" | "illustrator") {
  const email = `e2e-${role}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
  await page.goto("/register");
  if (role === "illustrator") await page.getByLabel("an illustrator", { exact: true }).check();
  await page.getByLabel("Name shown to others").fill(`E2E ${role}`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  return email;
}

async function signIn(page: import("@playwright/test").Page, email: string) {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Your account" })).toBeVisible();
}

// Each test registers its own account; keep the per-IP limit from tripping mid-suite.
test.beforeEach(clearAuthRateLimits);

test("register, sign in, edit the illustrator profile, sign out", async ({ page }) => {
  const email = await register(page, "illustrator");
  await signIn(page, email);
  await expect(page.getByText("Please confirm your email address")).toBeVisible();

  await page.getByRole("link", { name: "My profile" }).click();
  await expect(page.getByRole("heading", { name: "Your illustrator profile" })).toBeVisible();
  await page.getByLabel("About your work").fill("Soft watercolour animals for bedtime stories.");
  await page.getByRole("button", { name: /^Country/ }).click();
  await page.getByPlaceholder("Search…").fill("Pakistan");
  await page.getByRole("option", { name: "Pakistan" }).click();
  await page.getByLabel("Watercolour").check();
  await page.getByLabel("From", { exact: true }).fill("2500");
  await page.getByLabel("To", { exact: true }).fill("4500");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Profile saved." })).toBeVisible();

  await page.reload();
  await expect(page.getByLabel("From", { exact: true })).toHaveValue("2500");
  await expect(page.getByLabel("Watercolour")).toBeChecked();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Sign in" })).toBeVisible();
});

test("wrong password shows one generic message", async ({ page }) => {
  const email = await register(page, "author");
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("not-the-password-1");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Email or password is incorrect." })).toBeVisible();
});

test("register shows field errors next to inputs", async ({ page }) => {
  await page.goto("/register");
  await page.getByLabel("Name shown to others").fill("X");
  await page.getByLabel("Email").fill("not-an-email");
  await page.getByLabel("Password").fill("short");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByLabel("Email")).toHaveAttribute("aria-invalid", "true");
});

for (const path of ["/", "/register", "/sign-in", "/forgot-password"]) {
  test(`no WCAG 2.2 AA violations on ${path} (NFR-ACC-01)`, async ({ page }) => {
    await page.goto(path);
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
}
