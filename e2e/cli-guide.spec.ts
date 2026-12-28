import { expect, test } from "@playwright/test";

test("a visitor can find the guide and copy the install command", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await page.getByRole("link", { name: "CLI", exact: true }).click();
  await page.waitForURL("**/cli");
  await page.waitForLoadState("networkidle");
  await expect(
    page.getByRole("heading", { level: 1, name: "Set up the trk CLI" })
  ).toBeVisible();

  await page.getByRole("button", { name: "Copy PowerShell command" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    "irm https://issue-tracker-rose.vercel.app/install.ps1 | iex"
  );

  await page.getByRole("button", { name: "Copy macOS command" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    "curl -fsSL https://issue-tracker-rose.vercel.app/install.sh | sh"
  );
});

test("the guide fits a phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/cli");
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth
  );
  expect(overflow).toBe(0);
});
