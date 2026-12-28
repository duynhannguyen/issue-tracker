import { expect, test } from "@playwright/test";
import {
  addDaysIso,
  formatCalendarDate,
  formatDueDate,
  todayIsoUtc,
} from "../lib/dueDate";
import {
  createIssue,
  groupIdFromUrl,
  openDemoGroup,
  signInAsDemo,
  uniqueTitle,
} from "./helpers";

test("labels, overdue due dates, advanced filters, board badges, and bulk actions", async ({
  page,
}) => {
  await signInAsDemo(page);
  await openDemoGroup(page);
  const groupId = groupIdFromUrl(page);

  const issueTitle = uniqueTitle("Urgent overdue");
  const pastDueIso = addDaysIso(todayIsoUtc(), -3);
  const expectedActivityDate = formatCalendarDate(pastDueIso);

  // 1. Create and attach "Urgent" (red) label and set a past due date.
  await createIssue(page, issueTitle);
  await page.getByRole("link", { name: issueTitle }).click();
  await page.waitForURL(/\/issues\/\d+/);
  const issueUrl = page.url();

  await page.getByRole("button", { name: "Labels" }).click();
  await page.getByRole("button", { name: "Create label" }).click();
  await page.getByRole("textbox", { name: "Label name" }).fill("Urgent");
  await page.getByRole("button", { name: "Color red" }).click();

  const createLabelRes = page.waitForResponse(
    (res) =>
      res.request().method() === "POST" &&
      res.url().includes(`/api/groups/${groupId}/labels`)
  );
  const attachLabelRes = page.waitForResponse(
    (res) =>
      res.request().method() === "PATCH" && res.url().includes("/api/issue/")
  );
  await page.getByRole("button", { name: "Create", exact: true }).click();
  expect((await createLabelRes).ok()).toBe(true);
  expect((await attachLabelRes).ok()).toBe(true);
  await page.keyboard.press("Escape");

  const dueDateRes = page.waitForResponse(
    (res) =>
      res.request().method() === "PATCH" && res.url().includes("/api/issue/")
  );
  await page.getByLabel("Due date").fill(pastDueIso);
  expect((await dueDateRes).ok()).toBe(true);

  const detailsArticle = page.getByRole("article");
  await expect(
    detailsArticle.getByLabel("Labels").getByText("Urgent", { exact: true })
  ).toBeVisible();
  const overdueBadge = detailsArticle.locator('[data-accent-color="red"]', {
    hasText: "3d overdue",
  });
  await expect(overdueBadge).toBeVisible();
  await expect(page.getByRole("region", { name: "Activity" })).toContainText(
    `set due date to ${expectedActivityDate}`
  );

  // Confirm persistence across reload.
  await page.reload();
  await expect(page).toHaveURL(issueUrl);
  await expect(
    detailsArticle.getByLabel("Labels").getByText("Urgent", { exact: true })
  ).toBeVisible();
  await expect(overdueBadge).toBeVisible();
  await expect(page.getByRole("region", { name: "Activity" })).toContainText(
    `set due date to ${expectedActivityDate}`
  );

  // 2. Filter List by Label "Urgent" and Due "Overdue", then switch to Board.
  await page.goto(`/dashboard/groups/${groupId}/issues`);
  const rows = page.locator("tbody tr");
  const initialCount = await rows.count();
  expect(initialCount).toBeGreaterThan(1);

  await page.getByRole("combobox", { name: "Filter by label" }).click();
  await page.getByRole("option", { name: "Urgent" }).click();
  await expect(page).toHaveURL(/label=\d+/);

  await page.getByRole("combobox", { name: "Filter by due date" }).click();
  await page.getByRole("option", { name: "Overdue" }).click();
  await expect(page).toHaveURL(/due=overdue/);

  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText(issueTitle);
  await expect(rows.first()).toContainText("Urgent");
  await expect(rows.first()).toContainText("3d overdue");

  // Switch to Board view and confirm filters stay active with badges visible.
  await page
    .getByRole("navigation", { name: "View" })
    .getByRole("link", { name: "Board" })
    .click();
  await expect(page).toHaveURL(/view=board/);
  await expect(page).toHaveURL(/label=\d+/);
  await expect(page).toHaveURL(/due=overdue/);

  const openColumn = page.getByRole("region", { name: "Open" });
  const card = openColumn.getByRole("button", { name: issueTitle });
  await expect(card).toBeVisible();
  await expect(card).toContainText("Urgent");
  await expect(
    card.locator('[data-accent-color="red"]', { hasText: "3d overdue" })
  ).toBeVisible();

  await page.getByRole("link", { name: "Clear filters" }).click();
  await expect(page).not.toHaveURL(/label=/);
  await expect(page).not.toHaveURL(/due=/);
  await expect(page).toHaveURL(/view=board/);

  // 3. Bulk status update and bulk delete on List view.
  const bulkTitleA = uniqueTitle("Bulk A");
  const bulkTitleB = uniqueTitle("Bulk B");
  await createIssue(page, bulkTitleA);
  await createIssue(page, bulkTitleB);

  await page.goto(`/dashboard/groups/${groupId}/issues`);
  await page.getByRole("checkbox", { name: `Select ${bulkTitleA}` }).check();
  await page.getByRole("checkbox", { name: `Select ${bulkTitleB}` }).check();

  const bulkBar = page.getByRole("region", { name: "Bulk actions" });
  await expect(bulkBar).toContainText("2 selected");

  await bulkBar.getByRole("button", { name: "Status" }).click();
  const bulkStatusRes = page.waitForResponse(
    (res) =>
      res.request().method() === "POST" &&
      res.url().includes(`/api/groups/${groupId}/issues/bulk`)
  );
  await page.getByRole("menuitem", { name: "In progress" }).click();
  expect((await bulkStatusRes).ok()).toBe(true);
  await expect(page.getByText("Updated status on 2 issues")).toBeVisible();

  await page.reload();
  const rowA = page.locator("tbody tr").filter({ hasText: bulkTitleA });
  const rowB = page.locator("tbody tr").filter({ hasText: bulkTitleB });
  await expect(
    rowA.getByRole("button", { name: "Change status" })
  ).toContainText("In progress");
  await expect(
    rowB.getByRole("button", { name: "Change status" })
  ).toContainText("In progress");

  // Bulk due date popover: Apply sets date explicitly, Clear due date removes it.
  const futureDueIso = addDaysIso(todayIsoUtc(), 2);
  await page.getByRole("checkbox", { name: `Select ${bulkTitleB}` }).check();
  await expect(bulkBar).toContainText("1 selected");
  await bulkBar.getByRole("button", { name: "Due date" }).click();
  await page.getByLabel("Set due date").fill(futureDueIso);
  const bulkDueRes = page.waitForResponse(
    (res) =>
      res.request().method() === "POST" &&
      res.url().includes(`/api/groups/${groupId}/issues/bulk`)
  );
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  expect((await bulkDueRes).ok()).toBe(true);
  await expect(page.getByText("Updated due date on 1 issue")).toBeVisible();
  await expect(rowB).toContainText(
    formatDueDate(futureDueIso, { status: "IN_PROGRESS", todayIso: todayIsoUtc() })
  );

  await page.getByRole("checkbox", { name: `Select ${bulkTitleB}` }).check();
  await bulkBar.getByRole("button", { name: "Due date" }).click();
  const bulkClearDueRes = page.waitForResponse(
    (res) =>
      res.request().method() === "POST" &&
      res.url().includes(`/api/groups/${groupId}/issues/bulk`)
  );
  await page.getByRole("button", { name: "Clear due date" }).click();
  expect((await bulkClearDueRes).ok()).toBe(true);
  await expect(page.getByText("Cleared due date on 1 issue")).toBeVisible();

  // Bulk delete one issue via confirmation dialog.
  await page.getByRole("checkbox", { name: `Select ${bulkTitleA}` }).check();
  await expect(bulkBar).toContainText("1 selected");
  await bulkBar.getByRole("button", { name: "Delete" }).click();

  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("Delete 1 issue?");
  const bulkDeleteRes = page.waitForResponse(
    (res) =>
      res.request().method() === "POST" &&
      res.url().includes(`/api/groups/${groupId}/issues/bulk`)
  );
  await dialog.getByRole("button", { name: "Delete" }).click();
  expect((await bulkDeleteRes).ok()).toBe(true);
  await expect(page.getByText("Deleted 1 issue")).toBeVisible();

  await expect(page.getByRole("link", { name: bulkTitleA })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("link", { name: bulkTitleA })).toHaveCount(0);
  await expect(page.getByRole("link", { name: bulkTitleB })).toBeVisible();
});
