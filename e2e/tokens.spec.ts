import { expect, test } from "@playwright/test";
import { signInAsDemo } from "./helpers";
import { signInAsTestUser } from "./session";

test("create, use and revoke a token", async ({ page, context, request }) => {
  await signInAsTestUser(context, "trk-e2e");
  await page.goto("/dashboard/groups");
  await page.getByRole("button", { name: "Account" }).click();
  await page.getByRole("menuitem", { name: "API tokens" }).click();
  await page.waitForURL("**/settings/tokens");
  await page.waitForLoadState("networkidle");

  await page.getByLabel("Name").fill("Laptop");
  await page.getByRole("button", { name: "Create token" }).click();
  const secret = await page.getByLabel("New token").inputValue();
  await expect(page.getByText("trk login")).toBeVisible();

  const me = () =>
    request.get("/api/me", {
      headers: { authorization: `Bearer ${secret}` },
    });
  expect((await me()).status()).toBe(200);

  // The secret is shown once.
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(page.getByLabel("New token")).toHaveCount(0);

  await page.getByRole("button", { name: "Revoke Laptop" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Revoke" })
    .click();
  await expect(page.getByText("Revoked", { exact: true })).toBeVisible();
  expect((await me()).status()).toBe(401);
});

test("the demo user sees why tokens are off", async ({ page }) => {
  await signInAsDemo(page);
  await page.goto("/settings/tokens");

  await expect(
    page.getByText("API tokens are turned off in the demo.")
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Create token" })
  ).toHaveCount(0);
});

test("signed out, the page redirects home", async ({ page }) => {
  await page.goto("/settings/tokens");

  await expect(page).toHaveURL(/\/($|\?)/);
});
