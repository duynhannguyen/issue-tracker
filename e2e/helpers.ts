import { expect, type Page } from "@playwright/test";

/** Opens the home page and signs in with the "Try the demo" button. */
export async function signInAsDemo(page: Page): Promise<void> {
  await page.goto("/");
  // The button needs the page to finish loading its scripts.
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Try the demo" }).click();
  await page.waitForURL("**/dashboard/groups");
}

/** From the groups page, opens the demo group. */
export async function openDemoGroup(page: Page): Promise<void> {
  await page.getByRole("link", { name: /Demo board.*members/ }).click();
  await page.waitForURL(/\/dashboard\/groups\/\d+/);
  await expect(page.getByRole("heading").first()).toBeVisible();
}
