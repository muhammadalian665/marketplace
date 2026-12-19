import { expect, test, type Page } from "@playwright/test";
import { clearAuthRateLimits, markIllustratorApproved } from "./limits";
import { account, publishedProject } from "./journeys";

// Each test registers its own accounts; keep the per-IP limit from tripping mid-suite.
test.beforeEach(clearAuthRateLimits);

test("an illustrator applies, the author sees the application and declines it (FR-CAND-01, 08, 11)", async ({ browser, baseURL }) => {
  const authorPage = await browser.newPage({ baseURL });
  await account(authorPage, "author", "E2E Author");
  const { projectId, title } = await publishedProject(authorPage, baseURL!);

  const ill = await browser.newPage({ baseURL });
  const email = await account(ill, "illustrator", "E2E Inkwell");
  await markIllustratorApproved(email);
  await ill.goto(`/projects/${projectId}`);
  await expect(ill.getByRole("heading", { name: "The full brief" })).toBeVisible();
  await ill.getByLabel("Message to the author (optional)").fill("Crows are my favourite thing to draw.");
  await ill.getByRole("button", { name: "Send application" }).click();
  await expect(ill.getByRole("heading", { name: "You applied to this project" })).toBeVisible();
  await ill.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "My applications" }).click();
  await expect(ill.getByRole("link", { name: title, exact: true })).toBeVisible();
  await expect(ill.getByText("Under consideration")).toBeVisible();

  await authorPage.goto(`/projects/${projectId}`);
  await expect(authorPage.getByRole("heading", { name: "Applicants" })).toBeVisible();
  await expect(authorPage.getByRole("link", { name: "E2E Inkwell", exact: true })).toBeVisible();
  await expect(authorPage.getByText("Crows are my favourite thing to draw.")).toBeVisible();
  authorPage.once("dialog", (d) => void d.accept());
  await authorPage.getByRole("button", { name: "Decline E2E Inkwell" }).click();
  await expect(authorPage.getByText("Not selected")).toBeVisible();

  await ill.reload();
  await expect(ill.getByText("Not selected")).toBeVisible();
  await expect(ill.getByRole("button", { name: /^Withdraw/ })).toHaveCount(0);
  await authorPage.close();
  await ill.close();
});

test("the author chooses an illustrator, who then steps back (UC-07, UC-08)", async ({ browser, baseURL }) => {
  const authorPage = await browser.newPage({ baseURL });
  await account(authorPage, "author", "E2E Chooser");
  const { projectId, title } = await publishedProject(authorPage, baseURL!);

  const ill = await browser.newPage({ baseURL });
  const email = await account(ill, "illustrator", "E2E Brushwood");
  await markIllustratorApproved(email);
  const applied = await ill.request.post(`/api/v1/projects/${projectId}/applications`, { headers: { origin: baseURL! }, data: {} });
  expect(applied.status()).toBe(201);

  await authorPage.goto(`/projects/${projectId}`);
  authorPage.once("dialog", (d) => void d.accept());
  await authorPage.getByRole("button", { name: "Choose E2E Brushwood" }).click();
  await expect(authorPage.getByRole("heading", { name: "You chose E2E Brushwood" })).toBeVisible();
  await expect(authorPage.getByText("Illustrator chosen")).toBeVisible();

  await ill.goto("/my-applications");
  await expect(ill.getByRole("link", { name: title, exact: true })).toBeVisible();
  await expect(ill.getByText("Selected", { exact: true })).toBeVisible();
  ill.once("dialog", (d) => void d.accept());
  await ill.getByRole("button", { name: `Step back from ${title}` }).click();
  await expect(ill.getByText("Selection cancelled")).toBeVisible();

  await authorPage.reload();
  await expect(authorPage.getByText("Open for illustrators")).toBeVisible();
  await expect(authorPage.getByRole("heading", { name: /You chose/ })).toHaveCount(0);
  await authorPage.close();
  await ill.close();
});

test("an invited illustrator accepts; the author sees it and revokes another invitation (FR-CAND-02 to 04)", async ({ browser, baseURL }) => {
  const authorPage = await browser.newPage({ baseURL });
  await account(authorPage, "author", "E2E Inviter");
  const { projectId, title } = await publishedProject(authorPage, baseURL!);
  const headers = { origin: baseURL! };

  const ill = await browser.newPage({ baseURL });
  const email = await account(ill, "illustrator", "E2E Willow");
  await markIllustratorApproved(email);
  const other = await browser.newPage({ baseURL });
  const otherEmail = await account(other, "illustrator", "E2E Rowan");
  await markIllustratorApproved(otherEmail);

  const me = async (page: Page) => (await (await page.request.get("/api/v1/me")).json()).userId as string;
  for (const page of [ill, other]) {
    const res = await authorPage.request.post(`/api/v1/projects/${projectId}/invitations`, { headers, data: { illustratorId: await me(page) } });
    expect(res.status()).toBe(201);
  }

  await ill.goto("/my-applications");
  await expect(ill.getByText("You are invited.")).toBeVisible();
  await ill.getByRole("button", { name: `Accept invitation to ${title}` }).click();
  await expect(ill.getByText("Under consideration")).toBeVisible();

  await authorPage.goto(`/projects/${projectId}`);
  await expect(authorPage.getByRole("heading", { name: "Applicants and invitations" })).toBeVisible();
  await expect(authorPage.getByRole("button", { name: "Choose E2E Willow" })).toBeVisible();
  authorPage.once("dialog", (d) => void d.accept());
  await authorPage.getByRole("button", { name: "Revoke invitation to E2E Rowan" }).click();
  await expect(authorPage.getByText("No response")).toBeVisible();

  await other.goto("/my-applications");
  await expect(other.getByText("No response")).toBeVisible();
  for (const p of [authorPage, ill, other]) await p.close();
});
