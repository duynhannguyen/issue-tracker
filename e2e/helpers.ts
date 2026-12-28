import { expect, type Page } from "@playwright/test";

/** Opens the home page and signs in with the "Try the demo" button. */
export async function signInAsDemo(page: Page): Promise<void> {
  await signInAsDemoKeepingSummary(page);
  // A new browser has not seen last week yet, so the dialog is in the way.
  const dialog = page.getByRole("dialog", { name: "Your last week" });
  await dialog.getByRole("button", { name: "Dismiss" }).click();
  await expect(dialog).toHaveCount(0);
}

/** Signs in as the demo and leaves the weekly dialog open. */
export async function signInAsDemoKeepingSummary(page: Page): Promise<void> {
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

/** The id of the group in the current URL. */
export function groupIdFromUrl(page: Page): string {
  const match = page.url().match(/\/groups\/(\d+)/);
  if (!match) throw new Error(`No group in the URL: ${page.url()}`);
  return match[1];
}

/** Creates an issue in the group of the current page. It is OPEN, medium priority. */
export async function createIssue(page: Page, title: string): Promise<void> {
  await page.goto(`/dashboard/groups/${groupIdFromUrl(page)}/issues/new`);
  await page.getByLabel("Title").fill(title);
  await page.locator(".CodeMirror").click();
  await page.keyboard.type("Created by an end to end test.");
  await page.getByRole("button", { name: "Create issue" }).click();
  await page.waitForURL(/\/issues$/);
}

/** A title no other test uses. */
export const uniqueTitle = (prefix: string) => `${prefix} ${Date.now()}`;
