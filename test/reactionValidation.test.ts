import { describe, expect, it } from "vitest";
import { isSingleEmoji } from "@/lib/reactions";

describe("isSingleEmoji", () => {
  it.each(["👍", "❤️", "👍🏽", "👨‍💻"])("accepts %j", (emoji) => {
    expect(isSingleEmoji(emoji)).toBe(true);
  });

  it.each([
    "",
    "abc",
    "👍👍",
    "👍 hi",
    "<script>",
    "a".repeat(40),
    "\u0000",
  ])("rejects %j", (value) => {
    expect(isSingleEmoji(value)).toBe(false);
  });
});
