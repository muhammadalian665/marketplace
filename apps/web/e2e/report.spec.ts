import { expect, test } from "@playwright/test";
import { clearAuthRateLimits } from "./limits";
import { account, publishedProject } from "./journeys";

test.beforeEach(clearAuthRateLimits);

test("a signed-in user reports a project to the moderators (FR-MOD-03)", async ({ browser, baseURL }) => {
  const authorPage = await browser.newPage({ baseURL });
  await account(authorPage, "author", "E2E Reported");
  const { projectId } = await publishedProject(authorPage, baseURL!);

  const ill = await browser.newPage({ baseURL });
  await account(ill, "illustrator", "E2E Reporter");
  await ill.goto(`/projects/${projectId}`);
  await ill.getByRole("button", { name: "Report this project" }).click();
  await ill.getByRole("button", { name: "Send report" }).click();
  await expect(ill.getByText("Choose a reason.")).toBeVisible();
  await ill.getByRole("combobox", { name: "Reason" }).click();
  await ill.getByRole("option", { name: "Spam or scam" }).click();
  await ill.getByLabel("Anything we should know?").fill("Looks like a copy of another listing.");
  await ill.getByRole("button", { name: "Send report" }).click();
  await expect(ill.getByText("Thanks. Our moderators will look at it.")).toBeVisible();
});
