import { expect, test } from "@playwright/test";
import { signInAsDemo } from "./helpers";

test("open my week and go back one week", async ({ page }) => {
  await signInAsDemo(page);
  await page.getByRole("link", { name: "My week" }).click();
  await page.waitForURL("**/dashboard/week");
  await expect(
    page.getByRole("heading", { level: 1, name: "My week" }),
  ).toBeVisible();
  await expect(page.getByTestId("done-count")).toBeVisible();
  await expect(page.getByText("In progress")).toBeVisible();

  await page.getByRole("link", { name: "Previous week" }).click();
  await page.waitForURL("**/dashboard/week?week=*");
  await expect(page.getByRole("link", { name: "Next week" })).toBeVisible();
  // Current numbers belong to the current week only.
  await expect(page.getByText("In progress")).toHaveCount(0);
});

test("the week page fits a phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await signInAsDemo(page);
  await page.goto("/dashboard/week");
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
});
