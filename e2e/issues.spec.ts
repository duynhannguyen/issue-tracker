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
