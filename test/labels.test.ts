import { describe, expect, it } from "vitest";
import { timeAgo } from "@/app/helper/timeAgo";
import { changeText, notificationText } from "@/lib/labels";

describe("changeText", () => {
  it.each([
    ["STATUS", "OPEN", "IN_PROGRESS", "changed status from Open to In progress"],
    ["PRIORITY", "MEDIUM", "HIGH", "changed priority from Medium to High"],
    ["TITLE", "A", "B", 'changed the title from "A" to "B"'],
    ["DESCRIPTION", null, null, "edited the description"],
    ["ASSIGNEE", null, "Ben", "assigned this to Ben"],
    ["ASSIGNEE", "Ben", null, "unassigned Ben"],
    ["ASSIGNEE", "Ben", "Cat", "changed the assignee from Ben to Cat"],
    ["DUE_DATE", null, "2026-12-30", "set due date to Dec 30, 2026"],
    [
      "DUE_DATE",
      "2026-12-30",
      "2027-01-05",
      "changed due date from Dec 30, 2026 to Jan 5, 2027",
    ],
    ["DUE_DATE", "2026-12-30", null, "removed the due date"],
  ] as const)("describes %s %s to %s", (field, oldValue, newValue, text) => {
    expect(changeText({ field, oldValue, newValue })).toBe(text);
  });
});

describe("notificationText", () => {
  const about = {
    id: 1,
    issueId: 1,
    issueTitle: "T",
    actorName: "Ana",
    read: false,
    createdAt: "2026-12-22T00:00:00.000Z",
  };

  it("describes a comment and a status change", () => {
    expect(
      notificationText({
        ...about,
        actorName: "Ben",
        kind: "COMMENT",
        reason: "ACTIVITY",
      })
    ).toBe('Ben commented on "T"');
    expect(
      notificationText({
        ...about,
        actorName: "Ben",
        kind: "STATUS",
        status: "CLOSED",
      })
    ).toBe('Ben changed "T" to Closed');
  });

  it.each([
    ["Cat", true, 'Ana assigned you to "T"'],
    ["Ben", false, 'Ana assigned "T" to Ben'],
    [null, false, 'Ana unassigned "T"'],
  ])("describes assigning to %s", (assigneeName, assignedToYou, text) => {
    expect(
      notificationText({
        ...about,
        kind: "ASSIGNEE",
        assigneeName,
        assignedToYou,
      })
    ).toBe(text);
  });
});

describe("timeAgo", () => {
  // Local time, so that the day doesn't depend on the time zone.
  const now = new Date(2026, 11, 28, 12, 0, 0);
  const ago = (date: Date) => timeAgo(date.toISOString(), now);
  const before = (seconds: number) =>
    new Date(now.getTime() - seconds * 1000);

  it.each([
    [30, "just now"],
    [-30, "just now"], // the server's clock can be a little ahead
    [5 * 60, "5m ago"],
    [2 * 3600, "2h ago"],
    [3 * 86400, "3d ago"],
    [8 * 86400, "Dec 20"],
  ])("describes %s seconds ago as %s", (seconds, text) => {
    expect(ago(before(seconds))).toBe(text);
  });

  it("adds the year when it is another one", () => {
    expect(ago(new Date(2025, 11, 20, 12, 0, 0))).toBe("Dec 20, 2025");
  });
});
