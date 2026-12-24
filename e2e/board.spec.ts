import { expect, test } from "@playwright/test";
import {
  createIssue,
  groupIdFromUrl,
  openDemoGroup,
  signInAsDemo,
  uniqueTitle,
} from "./helpers";

test("a keyboard move changes the status and survives a reload", async ({
  page,
}) => {
  await signInAsDemo(page);
  await openDemoGroup(page);
  const title = uniqueTitle("Board test");
  await createIssue(page, title);
  await page.goto(
    `/dashboard/groups/${groupIdFromUrl(page)}/issues?view=board`
  );

  const open = page.getByRole("region", { name: "Open" });
  // The library gives each card the role "button" (it is the drag handle).
  const card = open.getByRole("button", { name: title });
  await card.focus();
  const saved = page.waitForResponse(
    (res) => res.request().method() === "PATCH" && res.url().includes("/api/issue/")
  );
  // The library lifts a card with Space, moves it with the arrows, and drops it with Space.
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Space");
  expect((await saved).ok()).toBe(true);

  await page.reload();
  const inProgress = page.getByRole("region", { name: "In progress" });
  await expect(inProgress.getByRole("button", { name: title })).toBeVisible();
  await expect(open.getByRole("button", { name: title })).toHaveCount(0);
});
