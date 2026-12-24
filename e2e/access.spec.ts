import { expect, test } from "@playwright/test";
import { signInAsDemo } from "./helpers";

test("anonymous visit to the dashboard goes to the sign-in page", async ({
  page,
}) => {
  await page.goto("/dashboard/groups");

  await expect(page).toHaveURL(/\/($|\?)/);
  await expect(
    page.getByRole("button", { name: "Sign in with Google" })
  ).toBeVisible();
});

test("the demo button signs in and lists the demo group", async ({ page }) => {
  await signInAsDemo(page);

  await expect(
    page.getByRole("link", { name: /Demo board.*members/ })
  ).toBeVisible();
});
