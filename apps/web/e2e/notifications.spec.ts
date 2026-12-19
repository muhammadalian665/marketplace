import { expect, test } from "@playwright/test";
import { clearAuthRateLimits, markIllustratorApproved } from "./limits";
import { account, publishedProject } from "./journeys";

test.beforeEach(clearAuthRateLimits);

test("an invitation shows up in the illustrator's notifications; email settings can be changed (FR-NOTIF-03, 05)", async ({ browser, baseURL }) => {
  const authorPage = await browser.newPage({ baseURL });
  await account(authorPage, "author", "E2E Lark");
  const { projectId, title } = await publishedProject(authorPage, baseURL!);

  const ill = await browser.newPage({ baseURL });
  const email = await account(ill, "illustrator", "E2E Sable");
  await markIllustratorApproved(email);
  const illustratorId = (await (await ill.request.get("/api/v1/me")).json()).userId;
  expect((await authorPage.request.post(`/api/v1/projects/${projectId}/invitations`, { headers: { origin: baseURL! }, data: { illustratorId } })).status()).toBe(201);

  // The worker relays the outbox event within seconds.
  await expect(async () => {
    await ill.goto("/notifications");
    await expect(ill.getByRole("link", { name: `E2E Lark invited you to “${title}”` })).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 30_000 });
  await expect(ill.getByText("New")).toBeVisible();

  await ill.goto("/account/emails");
  const updates = ill.getByRole("switch", { name: "Applications and invitations" });
  await expect(updates).toBeChecked();
  await updates.click();
  await expect(updates).not.toBeChecked();
  await ill.reload();
  await expect(ill.getByRole("switch", { name: "Applications and invitations" })).not.toBeChecked();
  await expect(ill.getByRole("switch", { name: "News and announcements" })).not.toBeChecked();
});
