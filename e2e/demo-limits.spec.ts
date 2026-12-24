import { expect, test } from "@playwright/test";
import { groupIdFromUrl, openDemoGroup, signInAsDemo } from "./helpers";

test("the demo user cannot invite", async ({ page }) => {
  await signInAsDemo(page);
  await openDemoGroup(page);
  await page.goto(`/dashboard/groups/${groupIdFromUrl(page)}/members`);

  await page.getByLabel("Email address").locator("visible=true").fill("someone@example.com");
  await page.getByRole("button", { name: "Send invite" }).locator("visible=true").click();

  await expect(
    page.getByText("Invites are turned off in the demo.")
  ).toBeVisible();
});
