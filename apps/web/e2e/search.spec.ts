import { expect, test } from "@playwright/test";
import { clearAuthRateLimits } from "./limits";
import { account, publishedProject } from "./journeys";

test.beforeEach(clearAuthRateLimits);

test("anyone finds a project by keyword; the illustrator directory filters by availability (FR-DISC-01, 02)", async ({ browser, baseURL }) => {
  const authorPage = await browser.newPage({ baseURL });
  await account(authorPage, "author", "E2E Finder");
  const { title } = await publishedProject(authorPage, baseURL!);

  const visitor = await browser.newPage({ baseURL });
  await visitor.goto("/projects");
  await visitor.getByRole("textbox", { name: "Search projects" }).fill(title.split(" ").pop()!);
  await visitor.keyboard.press("Enter");
  await expect(visitor).toHaveURL(/q=/);
  await expect(visitor.getByRole("link", { name: title, exact: true })).toBeVisible();

  // Budget filter in pounds (FR-DISC-02): the project's £2,000 minimum fits £2,500, not £1,000.
  const kw = encodeURIComponent(title.split(" ").pop()!);
  await visitor.goto(`/projects?q=${kw}&currency=GBP&budgetUpTo=2500`);
  await expect(visitor.getByRole("link", { name: title, exact: true })).toBeVisible();
  await visitor.goto(`/projects?q=${kw}&currency=GBP&budgetUpTo=1000`);
  await expect(visitor.getByRole("heading", { name: "No projects match yet" })).toBeVisible();

  await visitor.goto("/illustrators?availability=NOT_TAKING_WORK&q=nobody-matches-this-zzz");
  await expect(visitor.getByRole("heading", { name: "No illustrators match yet" })).toBeVisible();
  await expect(visitor.getByRole("button", { name: "Clear filters" })).toBeVisible();
});
