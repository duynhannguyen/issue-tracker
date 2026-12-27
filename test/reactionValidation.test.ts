import { describe, expect, it } from "vitest";
import { isSingleEmoji } from "@/lib/reactions";

describe("isSingleEmoji", () => {
  it.each(["👍", "❤️", "👍🏽", "👨‍💻", "🇺🇸", "🇻🇳", "1️⃣", "#️⃣", "*️⃣"])(
    "accepts %j",
    (emoji) => {
      expect(isSingleEmoji(emoji)).toBe(true);
    }
  );

  it.each([
    "",
    "abc",
    "👍👍",
    "👍 hi",
    "<script>",
    "a".repeat(40),
    "\u0000",
    "1",
    "#",
    "🇺",
    "🇺🇸a",
    "🇺🇸🇻🇳",
  ])("rejects %j", (value) => {
    expect(isSingleEmoji(value)).toBe(false);
  });
});
