import { describe, expect, it } from "vitest";
import { resolveTestDatabase } from "./testDatabase.mts";

describe("resolveTestDatabase", () => {
  it("refuses to run without TEST_DATABASE_URL", () => {
    expect(() => resolveTestDatabase({ DATABASE_URL: "a" })).toThrow(
      "TEST_DATABASE_URL"
    );
  });

  it("refuses to run against the app database", () => {
    expect(() =>
      resolveTestDatabase({ DATABASE_URL: "a", TEST_DATABASE_URL: "a" })
    ).toThrow("same as DATABASE_URL");
  });

  it("returns the test database", () => {
    expect(
      resolveTestDatabase({ DATABASE_URL: "a", TEST_DATABASE_URL: "b" })
    ).toBe("b");
  });
});
