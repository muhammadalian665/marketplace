import { expect, test } from "@playwright/test";
import { clearAuthRateLimits, markIllustratorApproved } from "./limits";
import { account, publishedProject } from "./journeys";

test.beforeEach(clearAuthRateLimits);

test("an illustrator saves a project and finds it under Saved (FR-DISC-06)", async ({ browser, baseURL }) => {
  const authorPage = await browser.newPage({ baseURL });
  await account(authorPage, "author", "E2E Heron");
  const { projectId, title } = await publishedProject(authorPage, baseURL!);

  const ill = await browser.newPage({ baseURL });
  await markIllustratorApproved(await account(ill, "illustrator", "E2E Wren"));
  await ill.goto(`/projects/${projectId}`);
  await ill.getByRole("button", { name: `Save ${title}` }).click();
  await expect(ill.getByRole("button", { name: `Remove ${title} from saved` })).toBeVisible();

  await ill.goto("/saved");
  await expect(ill.getByRole("link", { name: title, exact: true })).toBeVisible();
  await ill.getByRole("button", { name: `Remove ${title}` }).click();
  await expect(ill.getByText("Save projects you like from the project page.")).toBeVisible();
});
