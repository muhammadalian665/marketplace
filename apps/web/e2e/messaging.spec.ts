import { expect, test } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { clearAuthRateLimits, markIllustratorApproved } from "./limits";
import { account, publishedProject } from "./journeys";

test.beforeEach(clearAuthRateLimits);

test("author and illustrator talk in real time; the author waits for the invitee's reply (UC-11, AC-FR-MSG-02-01, AC-FR-MSG-03-01)", async ({ browser, baseURL }) => {
  const authorPage = await browser.newPage({ baseURL });
  await account(authorPage, "author", "E2E Quill");
  const { projectId, title } = await publishedProject(authorPage, baseURL!);

  const ill = await browser.newPage({ baseURL });
  const email = await account(ill, "illustrator", "E2E Brushwood");
  await markIllustratorApproved(email);
  const illustratorId = (await (await ill.request.get("/api/v1/me")).json()).userId;
  expect((await authorPage.request.post(`/api/v1/projects/${projectId}/invitations`, { headers: { origin: baseURL! }, data: { illustratorId } })).status()).toBe(201);

  // The author opens the conversation from the applicants list and writes first.
  await authorPage.goto(`/projects/${projectId}`);
  await authorPage.getByRole("link", { name: "Message E2E Brushwood" }).click();
  await expect(authorPage.getByRole("heading", { name: "E2E Brushwood" })).toBeVisible();
  await authorPage.getByRole("textbox", { name: "Message input" }).fill("Would you like to draw a kite-stealing crow?");
  await authorPage.keyboard.press("Enter");
  await expect(authorPage.getByText("Would you like to draw a kite-stealing crow?")).toBeVisible();
  await expect(authorPage.getByText("You can write again once E2E Brushwood replies to your invitation.")).toBeVisible();

  // The illustrator sees it unread, opens it, and replies; the author's page updates without a refresh.
  await ill.goto("/messages");
  await expect(ill.getByText("1 unread")).toBeVisible();
  await ill.getByRole("link", { name: "E2E Quill" }).click();
  await expect(ill.getByText("Would you like to draw a kite-stealing crow?")).toBeVisible();
  await ill.getByRole("textbox", { name: "Message input" }).fill("I love crows. Tell me about the girl!");
  await ill.keyboard.press("Enter");

  await expect(authorPage.getByText("I love crows. Tell me about the girl!")).toBeVisible({ timeout: 5000 });
  await expect(authorPage.getByRole("textbox", { name: "Message input" })).toBeVisible();

  await ill.goto("/messages");
  await expect(ill.getByRole("link", { name: "E2E Quill" })).toBeVisible();
  await expect(ill.getByText("1 unread")).toHaveCount(0);
  await expect(ill.getByText(title, { exact: false })).toBeVisible();

  // FR-MSG-07: the illustrator mutes the conversation, then blocks the author.
  await ill.getByRole("link", { name: "E2E Quill" }).click();
  await ill.getByRole("button", { name: "Mute" }).click();
  await expect(ill.getByRole("button", { name: "Unmute" })).toBeVisible();
  ill.once("dialog", (d) => void d.accept());
  await ill.getByRole("button", { name: "Block E2E Quill" }).click();
  await expect(ill.getByText("You blocked this author.")).toBeVisible();
  await authorPage.reload();
  await expect(authorPage.getByText("Messages can't be sent in this conversation.")).toBeVisible();
});

test("an illustrator sends a screened image; the author sees it (FR-MSG-04)", async ({ browser, baseURL }) => {
  const authorPage = await browser.newPage({ baseURL });
  await account(authorPage, "author", "E2E Plume");
  const { projectId } = await publishedProject(authorPage, baseURL!);
  const ill = await browser.newPage({ baseURL });
  await markIllustratorApproved(await account(ill, "illustrator", "E2E Easel"));
  await ill.request.post(`/api/v1/projects/${projectId}/applications`, { headers: { origin: baseURL! }, data: {} });

  await ill.goto("/messages");
  await ill.getByRole("link", { name: "E2E Plume" }).click();
  await ill.locator("input[type=file]").setInputFiles(fileURLToPath(new URL("./fixtures/sample.png", import.meta.url)));
  await expect(ill.getByText("1 of 3 images ready to send")).toBeVisible({ timeout: 60_000 });
  await ill.getByRole("textbox", { name: "Message input" }).fill("A first sketch");
  await ill.keyboard.press("Enter");
  await expect(ill.getByRole("img", { name: "image-1.webp" })).toBeVisible();

  await authorPage.goto("/messages");
  await authorPage.getByRole("link", { name: "E2E Easel" }).click();
  await expect(authorPage.getByText("A first sketch")).toBeVisible();
  await expect(authorPage.getByRole("img", { name: "image-1.webp" })).toBeVisible();
});
