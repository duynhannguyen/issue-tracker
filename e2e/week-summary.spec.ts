import { expect, test } from "@playwright/test";
import { signInAsDemoKeepingSummary } from "./helpers";

test("last week pops up once and stays closed", async ({ page }) => {
  await signInAsDemoKeepingSummary(page);
  const dialog = page.getByRole("dialog", { name: "Your last week" });
  await expect(dialog).toBeVisible();

  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog).toHaveCount(0);

  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(dialog).toHaveCount(0);
});

test("the dialog leads to My week, on a phone too", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await signInAsDemoKeepingSummary(page);
  const dialog = page.getByRole("dialog", { name: "Your last week" });
  await dialog.getByRole("link", { name: "See My week" }).click();
  await page.waitForURL("**/dashboard/week");
  await page.goto("/dashboard/groups");
  await page.waitForLoadState("networkidle");
  await expect(dialog).toHaveCount(0);
});
