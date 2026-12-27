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

test("inline status and assignee menus work on board cards and issue detail", async ({
  page,
}) => {
  await signInAsDemo(page);
  await openDemoGroup(page);
  const title = uniqueTitle("Inline edit");
  await createIssue(page, title);
  await page.goto(
    `/dashboard/groups/${groupIdFromUrl(page)}/issues?view=board`
  );

  // Change status and assignee directly on the board card.
  const openCard = page
    .getByRole("region", { name: "Open" })
    .getByRole("button", { name: title });
  await openCard.getByRole("button", { name: "Change assignee" }).click();
  const assigned = page.waitForResponse(
    (res) => res.request().method() === "PATCH" && res.url().includes("/api/issue/")
  );
  await page.getByRole("menuitemradio", { name: "Mai Tran" }).click();
  expect((await assigned).ok()).toBe(true);

  await openCard.getByRole("button", { name: "Change priority" }).click();
  const prioritized = page.waitForResponse(
    (res) => res.request().method() === "PATCH" && res.url().includes("/api/issue/")
  );
  await page.getByRole("menuitemradio", { name: "High" }).click();
  expect((await prioritized).ok()).toBe(true);

  await openCard.getByRole("button", { name: "Change status" }).click();
  const moved = page.waitForResponse(
    (res) => res.request().method() === "PATCH" && res.url().includes("/api/issue/")
  );
  await page.getByRole("menuitemradio", { name: "In progress" }).click();
  expect((await moved).ok()).toBe(true);

  await page.reload();
  const inProgress = page.getByRole("region", { name: "In progress" });
  const movedCard = inProgress.getByRole("button", { name: title });
  await expect(
    movedCard.getByRole("button", { name: "Change assignee" })
  ).toContainText("Mai Tran");
  await expect(
    movedCard.getByRole("button", { name: "Change priority" })
  ).toContainText("High");

  // Change status and priority directly on the issue detail page without opening Edit.
  await inProgress.getByRole("link", { name: title }).click();
  await expect(page).toHaveURL(/\/issues\/\d+/);
  const statusSelect = page.getByRole("combobox", { name: "Status" });
  await expect(statusSelect).toContainText("In progress");
  await statusSelect.click();
  const closed = page.waitForResponse(
    (res) => res.request().method() === "PATCH" && res.url().includes("/api/issue/")
  );
  await page.getByRole("option", { name: "Closed" }).click();
  expect((await closed).ok()).toBe(true);

  const prioritySelect = page.getByRole("combobox", { name: "Priority" });
  await expect(prioritySelect).toContainText("High");
  await prioritySelect.click();
  const lowered = page.waitForResponse(
    (res) => res.request().method() === "PATCH" && res.url().includes("/api/issue/")
  );
  await page.getByRole("option", { name: "Low" }).click();
  expect((await lowered).ok()).toBe(true);

  await page.reload();
  await expect(page.getByRole("combobox", { name: "Status" })).toContainText(
    "Closed"
  );
  await expect(page.getByRole("combobox", { name: "Priority" })).toContainText(
    "Low"
  );
});
