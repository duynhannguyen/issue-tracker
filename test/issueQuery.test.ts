import { describe, expect, it } from "vitest";
import {
  clampPage,
  type IssueListQuery,
  issueQueryString,
  parseIssueQuery,
} from "@/lib/issueQuery";

const defaults: IssueListQuery = {
  status: undefined,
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
