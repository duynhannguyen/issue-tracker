import { expect, type Page, test } from "@playwright/test";
import {
  createIssue,
  openDemoGroup,
  signInAsDemo,
  uniqueTitle,
} from "./helpers";

async function openNewIssue(page: Page, prefix: string): Promise<void> {
  const title = uniqueTitle(prefix);
  await createIssue(page, title);
  await page.getByRole("link", { name: title }).click();
  await page.waitForURL(/\/issues\/\d+/);
  await expect(page.getByRole("heading", { name: "Activity" })).toBeVisible();
}

async function postComment(page: Page, text: string): Promise<void> {
  await page.getByRole("textbox", { name: "Write a comment" }).fill(text);
  const response = page.waitForResponse(
    (res) =>
      res.url().includes("/comments") && res.request().method() === "POST"
  );
  await page.getByRole("button", { name: "Comment", exact: true }).click();
  expect((await response).ok()).toBe(true);
  await expect(
    page
      .getByRole("region", { name: "Activity" })
      .locator(":scope > ol > li")
      .filter({ hasText: text })
  ).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await signInAsDemo(page);
  await openDemoGroup(page);
});

test("reacting to a comment toggles count and survives reload", async ({
  page,
}) => {
  const body = uniqueTitle("React target");
  await openNewIssue(page, "Reaction test");
  await postComment(page, body);

  const commentItem = page
    .getByRole("region", { name: "Activity" })
    .locator(":scope > ol > li")
    .filter({ hasText: body });

  await commentItem.getByRole("button", { name: "Add reaction" }).click();
  const addResponse = page.waitForResponse(
    (res) =>
      res.url().includes("/reactions") && res.request().method() === "POST"
  );
  await page.getByRole("button", { name: "React with 👍" }).click();
  expect((await addResponse).ok()).toBe(true);

  const reactionButton = commentItem.getByRole("button", { name: "👍 1" });
  await expect(reactionButton).toHaveAttribute("aria-pressed", "true");

  await page.reload();
  await expect(commentItem).toBeVisible();
  await expect(reactionButton).toHaveAttribute("aria-pressed", "true");

  const removeResponse = page.waitForResponse(
    (res) =>
      res.url().includes("/reactions") && res.request().method() === "POST"
  );
  await reactionButton.click();
  expect((await removeResponse).ok()).toBe(true);
  await expect(commentItem.getByRole("button", { name: /^👍 / })).toHaveCount(
    0
  );
});

test("mentioning a teammate renders a styled mention pill and survives reload", async ({
  page,
}) => {
  const suffix = uniqueTitle("please check");
  await openNewIssue(page, "Mention test");

  const box = page.getByRole("textbox", { name: "Write a comment" });
  await box.click();
  await box.pressSequentially("Hello @Mai");

  const listbox = page.getByRole("listbox", { name: "Mention a member" });
  await expect(listbox).toBeVisible();
  await expect(listbox.getByRole("option", { name: /Mai Tran/ })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(listbox).toBeHidden();
  await expect(box).toHaveValue("Hello @Mai Tran ");

  await box.pressSequentially(suffix);
  const commentResponse = page.waitForResponse(
    (res) =>
      res.url().includes("/comments") && res.request().method() === "POST"
  );
  await page.getByRole("button", { name: "Comment", exact: true }).click();
  expect((await commentResponse).ok()).toBe(true);

  const commentItem = page
    .getByRole("region", { name: "Activity" })
    .locator(":scope > ol > li")
    .filter({ hasText: suffix });
  await expect(commentItem.getByText("@Mai Tran", { exact: true })).toBeVisible();
  await expect(
    commentItem.getByRole("link", { name: /Mai Tran/ })
  ).toHaveCount(0);

  await page.reload();

  await expect(commentItem.getByText("@Mai Tran", { exact: true })).toBeVisible();
  await expect(
    commentItem.getByRole("link", { name: /Mai Tran/ })
  ).toHaveCount(0);
});

test("replying to a comment nests it under the root and survives reload", async ({
  page,
}) => {
  const rootBody = uniqueTitle("Root comment");
  const replyBody = uniqueTitle("Nested reply");
  await openNewIssue(page, "Reply test");
  await postComment(page, rootBody);

  const rootItem = page
    .getByRole("region", { name: "Activity" })
    .locator(":scope > ol > li")
    .filter({ hasText: rootBody });

  await rootItem.getByRole("button", { name: /^Reply to comment by / }).click();
  await rootItem
    .getByRole("textbox", { name: /^Reply to comment by / })
    .fill(replyBody);
  const replyResponse = page.waitForResponse(
    (res) =>
      res.url().includes("/comments") && res.request().method() === "POST"
  );
  await rootItem.getByRole("button", { name: "Reply", exact: true }).click();
  expect((await replyResponse).ok()).toBe(true);

  const replyList = rootItem.locator(":scope > ol");
  await expect(replyList.getByText(replyBody)).toBeVisible();

  await page.reload();

  await expect(replyList.getByText(replyBody)).toBeVisible();
  await expect(
    replyList.getByRole("button", { name: /^Reply to comment by / })
  ).toHaveCount(0);
});
