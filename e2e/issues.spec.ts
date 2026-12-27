import { expect, test } from "@playwright/test";
import { DEMO_SEARCH_WORD } from "../lib/demo";
import {
  createIssue,
  openDemoGroup,
  signInAsDemo,
  uniqueTitle,
} from "./helpers";

test.beforeEach(async ({ page }) => {
  await signInAsDemo(page);
  await openDemoGroup(page);
});

test("search shows only matching issues, and Clear brings the rest back", async ({
  page,
}) => {
  const rows = page.locator("tbody tr");
  await page.getByRole("textbox", { name: "Search issues" }).fill(DEMO_SEARCH_WORD);
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page).toHaveURL(/q=/);

  const matching = await rows.allTextContents();
  expect(matching.length).toBeGreaterThanOrEqual(3);
  for (const text of matching) {
    expect(text.toLowerCase()).toContain(DEMO_SEARCH_WORD);
  }

  await page.getByRole("link", { name: "Clear", exact: true }).click();
  await expect(page).not.toHaveURL(/q=/);
  await expect(rows).not.toHaveCount(matching.length);
});

test("a new issue shows in the list", async ({ page }) => {
  const title = uniqueTitle("List test");

  await createIssue(page, title);

  await expect(page.getByRole("link", { name: title })).toBeVisible();
});

test("inline status, priority, and assignee menus work in the list view", async ({
  page,
}) => {
  const title = uniqueTitle("List inline");
  await createIssue(page, title);

  const row = page.locator("tbody tr").filter({ hasText: title });
  await expect(row).toBeVisible();

  await row.getByRole("button", { name: "Change status" }).click();
  const moved = page.waitForResponse(
    (res) => res.request().method() === "PATCH" && res.url().includes("/api/issue/")
  );
  await page.getByRole("menuitemradio", { name: "In progress" }).click();
  expect((await moved).ok()).toBe(true);

  await row.getByRole("button", { name: "Change priority" }).click();
  const prioritized = page.waitForResponse(
    (res) => res.request().method() === "PATCH" && res.url().includes("/api/issue/")
  );
  await page.getByRole("menuitemradio", { name: "High" }).click();
  expect((await prioritized).ok()).toBe(true);

  await row.getByRole("button", { name: "Change assignee" }).click();
  const assigned = page.waitForResponse(
    (res) => res.request().method() === "PATCH" && res.url().includes("/api/issue/")
  );
  await page.getByRole("menuitemradio", { name: "Long Pham" }).click();
  expect((await assigned).ok()).toBe(true);

  await page.reload();
  await expect(row.getByRole("button", { name: "Change status" })).toContainText(
    "In progress"
  );
  await expect(row.getByRole("button", { name: "Change priority" })).toContainText(
    "High"
  );
  await expect(row.getByRole("button", { name: "Change assignee" })).toContainText(
    "Long Pham"
  );
});
