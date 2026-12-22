import { describe, expect, it } from "vitest";
import { resolveTestDatabase } from "./testDatabase.mts";

const local = "postgresql://postgres:postgres@127.0.0.1:5433/issue_tracker_test";

describe("resolveTestDatabase", () => {
  it("refuses to run without TEST_DATABASE_URL", () => {
    expect(() => resolveTestDatabase({ DATABASE_URL: "a" })).toThrow(
      "TEST_DATABASE_URL"
    );
  });

  it.each([
    ["a remote database", "postgresql://u:p@db.neon.tech/issue_tracker_test"],
    ["the local development database", local.replace("_test", "")],
  ])("refuses to run against %s", (_, url) => {
    expect(() => resolveTestDatabase({ TEST_DATABASE_URL: url })).toThrow(
      "must be a local database"
    );
  });

  it("returns the test database", () => {
    expect(resolveTestDatabase({ TEST_DATABASE_URL: local })).toBe(local);
  });
});
