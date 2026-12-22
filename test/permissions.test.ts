import { describe, expect, it } from "vitest";
import {
  canAssignIssue,
  canDeleteIssue,
  canEditIssue,
  canLeaveGroup,
  canManageMembers,
} from "@/lib/permissions";

const issues = {
  author: { authorId: "me", assignedToUserId: null },
  assignee: { authorId: "someone", assignedToUserId: "me" },
  none: { authorId: "someone", assignedToUserId: null },
};

describe("issue permissions", () => {
  it.each([
    ["OWNER", "none", true, true, true],
    ["MEMBER", "author", true, true, true],
    ["MEMBER", "assignee", true, false, false],
    ["MEMBER", "none", false, false, false],
  ] as const)(
    "%s who is %s: edit %s, assign %s, delete %s",
    (role, relation, edit, assign, remove) => {
      const actor = { userId: "me", role };
      const issue = issues[relation];
      expect(canEditIssue(actor, issue)).toBe(edit);
      expect(canAssignIssue(actor, issue)).toBe(assign);
      expect(canDeleteIssue(actor, issue)).toBe(remove);
    }
  );
});

describe("group permissions", () => {
  it("lets only the owner manage members", () => {
    expect(canManageMembers({ userId: "me", role: "OWNER" })).toBe(true);
    expect(canManageMembers({ userId: "me", role: "MEMBER" })).toBe(false);
  });

  it("lets members leave, but not the owner", () => {
    expect(canLeaveGroup({ userId: "me", role: "OWNER" })).toBe(false);
    expect(canLeaveGroup({ userId: "me", role: "MEMBER" })).toBe(true);
  });
});
