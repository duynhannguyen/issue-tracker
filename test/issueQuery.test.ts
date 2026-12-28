import { describe, expect, it } from "vitest";
import {
  clampPage,
  hasActiveFilters,
  type IssueListQuery,
  issueQueryString,
  parseIssueQuery,
} from "@/lib/issueQuery";

const defaults: IssueListQuery = {
  status: undefined,
  priority: undefined,
  assignee: undefined,
  label: undefined,
  due: undefined,
  orderBy: "createdAt",
  dir: "desc",
  page: 1,
  q: undefined,
  view: "list",
};

describe("parseIssueQuery", () => {
  it("shows the newest issues first by default", () => {
    expect(parseIssueQuery({})).toEqual(defaults);
  });

  it("reads a valid query", () => {
    expect(
      parseIssueQuery({ status: "OPEN", orderBy: "title", dir: "asc", page: "3" })
    ).toEqual({ ...defaults, status: "OPEN", orderBy: "title", dir: "asc", page: 3 });
  });

  it.each([
    [{ status: "DONE", orderBy: "password", dir: "up", page: "-1" }],
    [{ status: ["OPEN", "CLOSED"], page: "2abc" }],
    [{ page: "0" }],
    [{ page: "99999999999999999999" }],
  ])("falls back to the defaults for %j", (raw) => {
    expect(parseIssueQuery(raw)).toEqual(defaults);
  });
});

describe("search and view in the query", () => {
  it("trims the search text", () => {
    expect(parseIssueQuery({ q: "  login  " }).q).toBe("login");
  });

  it("ignores a search of only spaces or a list of values", () => {
    expect(parseIssueQuery({ q: "   " }).q).toBeUndefined();
    expect(parseIssueQuery({ q: ["a", "b"] }).q).toBeUndefined();
  });

  it("cuts a search to 100 letters", () => {
    expect(parseIssueQuery({ q: "x".repeat(150) }).q).toHaveLength(100);
  });

  it("drops the NUL letter, which Postgres cannot search for", () => {
    expect(parseIssueQuery({ q: "lo\u0000gin" }).q).toBe("login");
    expect(parseIssueQuery({ q: "\u0000" }).q).toBeUndefined();
  });

  it("does not cut a letter made of two code units in half", () => {
    const q = parseIssueQuery({ q: "😀".repeat(150) }).q!;
    expect(Array.from(q)).toHaveLength(100);
    expect(q).toBe("😀".repeat(100));
  });

  it("reads the board view and falls back to the list", () => {
    expect(parseIssueQuery({ view: "board" }).view).toBe("board");
    expect(parseIssueQuery({ view: "grid" }).view).toBe("list");
  });

  it("puts the search and the board view in the link", () => {
    expect(issueQueryString(defaults, { q: "bug" })).toBe("?q=bug");
    expect(issueQueryString(defaults, { view: "board" })).toBe("?view=board");
    expect(issueQueryString(defaults, { q: "a b&c" })).toBe("?q=a+b%26c");
  });
});

describe("issueQueryString", () => {
  it("applies the change and leaves out default values", () => {
    expect(
      issueQueryString(
        { ...defaults, status: "OPEN", orderBy: "title", dir: "asc", page: 3 },
        { status: "CLOSED", page: 1 }
      )
    ).toBe("?status=CLOSED&orderBy=title&dir=asc");
    expect(
      issueQueryString({ ...defaults, status: "OPEN" }, { status: undefined })
    ).toBe("");
    expect(issueQueryString(defaults, { page: 2 })).toBe("?page=2");
  });
});

it("clampPage stays between the first and the last page", () => {
  expect([clampPage(5, 11), clampPage(2, 10), clampPage(1, 0)]).toEqual([
    2, 1, 1,
  ]);
});

describe("advanced filters and due-date sorting", () => {
  it("parses priority, assignee, label, due, and orderBy=dueDate", () => {
    expect(
      parseIssueQuery({
        priority: "HIGH",
        assignee: "me",
        label: "12",
        due: "overdue",
        orderBy: "dueDate",
        dir: "asc",
      })
    ).toEqual({
      ...defaults,
      priority: "HIGH",
      assignee: "me",
      label: 12,
      due: "overdue",
      orderBy: "dueDate",
      dir: "asc",
    });
    expect(parseIssueQuery({ assignee: "unassigned" }).assignee).toBe(
      "unassigned"
    );
    expect(parseIssueQuery({ assignee: "  user_123  " }).assignee).toBe(
      "user_123"
    );
    expect(parseIssueQuery({ due: "soon" }).due).toBe("soon");
    expect(parseIssueQuery({ due: "none" }).due).toBe("none");
  });

  it.each([
    [{ priority: "URGENT" }],
    [{ priority: ["HIGH", "LOW"] }],
    [{ assignee: "" }],
    [{ assignee: "   " }],
    [{ assignee: "\u0000" }],
    [{ assignee: "user\u0000id" }],
    [{ assignee: ["me", "unassigned"] }],
    [{ label: "0" }],
    [{ label: "-1" }],
    [{ label: "2abc" }],
    [{ label: "99999999999999999999" }],
    [{ label: ["1", "2"] }],
    [{ due: "later" }],
    [{ due: ["overdue", "soon"] }],
  ])("ignores unrecognized or invalid filter values for %j", (raw) => {
    expect(parseIssueQuery(raw)).toEqual(defaults);
  });

  it("round-trips and clears advanced filters and due-date sorting", () => {
    const full: IssueListQuery = {
      ...defaults,
      status: "OPEN",
      priority: "HIGH",
      assignee: "me",
      label: 7,
      due: "soon",
      orderBy: "dueDate",
      dir: "asc",
    };
    const qs = issueQueryString(full, {});
    expect(qs).toBe(
      "?status=OPEN&priority=HIGH&assignee=me&label=7&due=soon&orderBy=dueDate&dir=asc"
    );
    const parsed = parseIssueQuery(
      Object.fromEntries(new URLSearchParams(qs.slice(1)))
    );
    expect(parsed).toEqual(full);
    expect(
      issueQueryString(full, {
        status: undefined,
        priority: undefined,
        assignee: undefined,
        label: undefined,
        due: undefined,
        orderBy: "createdAt",
        dir: "desc",
      })
    ).toBe("");
    expect(issueQueryString(defaults, { orderBy: "dueDate" })).toBe(
      "?orderBy=dueDate&dir=desc"
    );
  });

  it("hasActiveFilters ignores defaults and status-only, and detects any other filter", () => {
    expect(hasActiveFilters(defaults)).toBe(false);
    expect(hasActiveFilters({ status: "OPEN" })).toBe(false);
    expect(hasActiveFilters({ q: "bug" })).toBe(true);
    expect(hasActiveFilters({ priority: "LOW" })).toBe(true);
    expect(hasActiveFilters({ assignee: "me" })).toBe(true);
    expect(hasActiveFilters({ label: 1 })).toBe(true);
    expect(hasActiveFilters({ due: "none" })).toBe(true);
    expect(hasActiveFilters({ status: "CLOSED", due: "overdue" })).toBe(true);
  });
});
