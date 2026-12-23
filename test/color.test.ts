import { expect, it } from "vitest";
import { readableTextColor } from "@/lib/color";

it.each([
  ["#ffb300", "black"],
  ["#FFFFFF", "black"],
  ["#1d4ed8", "white"],
  ["#000000", "white"],
  ["#ff0000", "black"], // 5.25:1, white has only 4:1
  ["not a color", "black"], // the browser ignores it, so the panel stays white
])("on %s the text is %s", (background, text) => {
  expect(readableTextColor(background)).toBe(text);
});
