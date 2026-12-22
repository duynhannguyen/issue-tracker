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
};

describe("parseIssueQuery", () => {
  it("shows the newest issues first by default", () => {
    expect(parseIssueQuery({})).toEqual(defaults);
  });

  it("reads a valid query", () => {
    expect(
      parseIssueQuery({ status: "OPEN", orderBy: "title", dir: "asc", page: "3" })
    ).toEqual({ status: "OPEN", orderBy: "title", dir: "asc", page: 3 });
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

describe("issueQueryString", () => {
  it("applies the change and leaves out default values", () => {
    expect(
      issueQueryString(
        { status: "OPEN", orderBy: "title", dir: "asc", page: 3 },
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
