import { describe, expect, it } from "vitest";
import {
  addDaysIso,
  DUE_FILTERS,
  DUE_SOON_DAYS,
  formatCalendarDate,
  formatDueDate,
  getDueDateState,
  parseIsoDate,
  todayIsoUtc,
  toIsoDate,
} from "@/lib/dueDate";
import {
  DEFAULT_LABEL_COLOR,
  isLabelColor,
  LABEL_COLORS,
  MAX_LABEL_NAME_LENGTH,
  MAX_LABELS_PER_GROUP,
  MAX_LABELS_PER_ISSUE,
  MAX_VISIBLE_CARD_LABELS,
} from "@/lib/issueLabelsConstants";

describe("dueDate helpers", () => {
  it("parses valid calendar dates as UTC midnight", () => {
    const parsed = parseIsoDate("2026-12-30");
    expect(parsed?.toISOString()).toBe("2026-12-30T00:00:00.000Z");
  });

  it.each([
    "2026-02-30",
    "2026-13-01",
    "not-a-date",
    "2026-12-30T10:00:00Z",
  ])("rejects invalid date %s", (value) => {
    expect(parseIsoDate(value)).toBeNull();
  });

  it("round-trips UTC midnight dates with toIsoDate", () => {
    expect(toIsoDate(parseIsoDate("2026-12-30"))).toBe("2026-12-30");
    expect(toIsoDate(null)).toBeNull();
    expect(toIsoDate(undefined)).toBeNull();
  });

  it("computes todayIsoUtc and addDaysIso across year boundaries", () => {
    expect(todayIsoUtc(new Date("2026-12-27T23:59:59.000Z"))).toBe("2026-12-27");
    expect(addDaysIso("2026-12-30", DUE_SOON_DAYS)).toBe("2027-01-02");
    expect(DUE_FILTERS).toEqual(["overdue", "soon", "none"]);
  });

  it.each([
    [null, "OPEN", "none"],
    ["2026-12-26", "OPEN", "overdue"],
    ["2026-12-26", "CLOSED", "done"],
    ["2026-12-27", "OPEN", "soon"],
    ["2026-12-30", "IN_PROGRESS", "soon"],
    ["2026-12-31", "OPEN", "upcoming"],
  ] as const)(
    "classifies %s with status %s as %s",
    (dueDate, status, expected) => {
      expect(getDueDateState(dueDate, status, "2026-12-27")).toBe(expected);
    }
  );

  it.each([
    ["2026-12-27", undefined, "Today"],
    ["2026-12-28", undefined, "Tomorrow"],
    ["2026-12-25", undefined, "2d overdue"],
    ["2026-12-25", "CLOSED", "Dec 25"],
    ["2026-12-30", "OPEN", "Dec 30"],
    ["2027-01-05", "OPEN", "Jan 5, 2027"],
    ["2026-12-27", "CLOSED", "Dec 27"],
    ["2026-12-28", "CLOSED", "Dec 28"],
  ] as const)(
    "formats %s (status=%s) as %s",
    (dueDate, status, expected) => {
      expect(formatDueDate(dueDate, { status, todayIso: "2026-12-27" })).toBe(
        expected
      );
    }
  );

  it("formats calendar dates with year", () => {
    expect(formatCalendarDate("2026-12-30")).toBe("Dec 30, 2026");
    expect(formatCalendarDate("2027-01-05")).toBe("Jan 5, 2027");
  });
});

describe("issue label constants", () => {
  it("validates allowed Radix label colors and exposes expected limits", () => {
    expect(isLabelColor("red")).toBe(true);
    expect(isLabelColor("#ff0000")).toBe(false);
    expect(LABEL_COLORS).toContain(DEFAULT_LABEL_COLOR);
    expect(MAX_LABEL_NAME_LENGTH).toBe(32);
    expect(MAX_LABELS_PER_GROUP).toBe(25);
    expect(MAX_LABELS_PER_ISSUE).toBe(10);
    expect(MAX_VISIBLE_CARD_LABELS).toBe(3);
  });
});
