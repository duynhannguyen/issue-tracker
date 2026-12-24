import { describe, expect, test } from "vitest";
import { DEMO_EMAIL, demoEnabled, isDemoUser } from "@/lib/demo";

describe("isDemoUser", () => {
  test("is true for the demo email, in any case", () => {
    expect(isDemoUser({ email: DEMO_EMAIL })).toBe(true);
    expect(isDemoUser({ email: "DEMO@issue-tracker.dev" })).toBe(true);
  });

  test("is false for anyone else", () => {
    expect(isDemoUser({ email: "ana@test.dev" })).toBe(false);
    expect(isDemoUser({ email: null })).toBe(false);
    expect(isDemoUser(null)).toBe(false);
    expect(isDemoUser(undefined)).toBe(false);
  });
});

describe("demoEnabled", () => {
  test("is true only for the text true", () => {
    expect(demoEnabled({ DEMO_ENABLED: "true" })).toBe(true);
    for (const value of ["1", "false", "", undefined]) {
      expect(demoEnabled({ DEMO_ENABLED: value })).toBe(false);
    }
    expect(demoEnabled({})).toBe(false);
  });
});
