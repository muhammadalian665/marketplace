import { expect, test, type Page } from "@playwright/test";
import { clearAuthRateLimits, markEmailVerified } from "./limits";
import { account, publishedProject } from "./journeys";

const password = "coral-teapot-lantern-7";

// Each test registers its own account; keep the per-IP limit from tripping mid-suite.
test.beforeEach(clearAuthRateLimits);

async function newAuthor(page: Page): Promise<string> {
  const email = `e2e-projects-${Date.now()}@example.com`;
  await page.goto("/register");
  await page.getByLabel("Name shown to others").fill("E2E Storyteller");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Your account" })).toBeVisible();
  return email;
}

// Short lists render a combobox trigger (long, searchable ones render a button).
async function pick(page: Page, label: string) {
  await page.getByRole("combobox", { name: label, exact: true }).click();
  await page.getByRole("option").first().click();
}

test("an author drafts a book project, must verify email, then publishes it (FR-PROJ-01, FR-PROJ-02)", async ({ page, browser, baseURL }) => {
  const email = await newAuthor(page);
  const title = `The Lighthouse Cat ${Date.now()}`;

  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "My projects" }).click();
  await expect(page.getByRole("heading", { name: "Your first book starts here" })).toBeVisible();
  await page.getByRole("link", { name: "Start a new book" }).first().click();

  await page.getByLabel("Book title").fill(title);
  await page.getByLabel("Public summary").fill("A picture book about a cat who keeps a lighthouse.");
  await page.getByLabel("Full brief").fill("Thirty-two pages of night seas, warm lamplight and one very brave cat.");
  await pick(page, "Age group");
  await pick(page, "Genre");
  await page.getByLabel("Watercolour").check();
  await page.getByLabel("From", { exact: true }).fill("2000");
  await page.getByLabel("To", { exact: true }).fill("4000");
  const next = new Date(Date.now() + 120 * 86_400_000);
  await page.getByLabel("Delivery date").fill(next.toLocaleDateString("en-US", { month: "2-digit", day: "2-digit", year: "numeric" }));
  await page.getByLabel("Delivery date").press("Enter");
  await page.getByRole("button", { name: "Save draft" }).click();

  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.getByText("Only you can see this draft.")).toBeVisible();

  await page.getByRole("button", { name: "Publish project" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Confirm your email address before publishing" })).toBeVisible();

  await markEmailVerified(email);
  await page.getByRole("button", { name: "Publish project" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Published!" })).toBeVisible();
  await expect(page.getByText("Open for illustrators")).toBeVisible();
  await expect(page.getByRole("heading", { name: "The full brief" })).toBeVisible();

  await page.getByRole("link", { name: "My book projects" }).click();
  await expect(page.getByRole("link", { name: title })).toBeVisible();

  // A visitor finds it in discovery and sees a teaser, not the brief (FR-PROJ-04, D-12).
  const visitor = await browser.newPage({ baseURL });
  await visitor.goto("/projects");
  await expect(visitor.getByRole("heading", { name: "Stories looking for pictures" })).toBeVisible();
  await visitor.getByRole("link", { name: title }).click();
  await expect(visitor.getByRole("heading", { name: title })).toBeVisible();
  await expect(visitor.getByText("Illustrators: sign in to read the full brief.")).toBeVisible();
  await expect(visitor.getByRole("heading", { name: "The full brief" })).toHaveCount(0);
  await visitor.close();
});

test("the project form shows field errors next to the inputs", async ({ page }) => {
  await newAuthor(page);
  await page.goto("/projects/new");
  await page.getByLabel("Book title").fill("X");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByLabel("Book title")).toHaveAttribute("aria-invalid", "true");
});

test("the author closes an open project without a match (FR-PROJ-05)", async ({ page, baseURL }) => {
  await clearAuthRateLimits();
  await account(page, "author", "E2E Closer");
  const { projectId } = await publishedProject(page, baseURL!);
  await page.goto(`/projects/${projectId}`);
  page.once("dialog", (d) => void d.accept());
  await page.getByRole("button", { name: "Close project" }).click();
  await expect(page.getByText("The project is closed.")).toBeVisible();
  await expect(page.getByText("Closed", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Close project" })).toHaveCount(0);
});

test("the author edits a published project and the change is saved with history (FR-PROJ-03)", async ({ page, baseURL }) => {
  await clearAuthRateLimits();
  await account(page, "author", "E2E Editor");
  const { projectId } = await publishedProject(page, baseURL!);
  await page.goto(`/projects/${projectId}`);
  await page.getByRole("button", { name: "Edit details" }).click();
  await page.getByLabel("Title").fill("The Kite Thief Returns");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Changes saved.", { exact: false })).toBeVisible();
  await expect(page.getByRole("heading", { name: "The Kite Thief Returns" })).toBeVisible();
  const versions = await (await page.request.get(`/api/v1/projects/${projectId}/versions`)).json();
  expect(versions.items[0].changedFields).toEqual(["title"]);
});
