import { expect, test } from "@playwright/test";
import { signInAsDemo } from "./helpers";

test("the dark choice survives a reload", async ({ page }) => {
  await signInAsDemo(page);

  await page.getByRole("button", { name: "Theme" }).click();
  await page.getByRole("menuitemradio", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);

  await page.reload();
  await expect(page.locator("html")).toHaveClass(/dark/);
});
