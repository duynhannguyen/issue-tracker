import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

// Emails are not themed: mail programs show them on white.
const SKIPPED = ["EmailTemplate.tsx"];
const FIXED_COLORS = /\b(bg-white|bg-black|text-black)\b/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(file);
    return /\.(tsx|css)$/.test(entry.name) && !SKIPPED.includes(entry.name)
      ? [file]
      : [];
  });
}

it("uses theme tokens, not fixed white or black, in the app", () => {
  const offenders = sourceFiles("app").filter((file) =>
    FIXED_COLORS.test(readFileSync(file, "utf8"))
  );
  expect(offenders).toEqual([]);
});

// Tailwind's default border color is light gray, which shows in dark mode.
const BORDER_WITHOUT_COLOR =
  /(\bdivide-[xy]\b|\bborder(-[tblrxy])?(?=[\s"'`]))/;
const HAS_THEME_COLOR = /(border|divide)-\[/;

it("gives every border and divider a theme color", () => {
  const offenders = sourceFiles("app").flatMap((file) =>
    readFileSync(file, "utf8")
      .split("\n")
      .map((line, i) => ({ line, at: `${file}:${i + 1}` }))
      .filter(
        ({ line }) =>
          BORDER_WITHOUT_COLOR.test(line) && !HAS_THEME_COLOR.test(line)
      )
      .map(({ at }) => at)
  );
  expect(offenders).toEqual([]);
});
