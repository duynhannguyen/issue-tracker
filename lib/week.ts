// Weeks run Monday to Sunday in Vietnam time. This file imports nothing, so the
// browser can use it too.

// Vietnam has no daylight saving time, so a fixed offset is enough.
const OFFSET_MS = 7 * 3_600_000;
const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;

/** Counts weeks from the week of 1970-01-05, a Monday, in Vietnam time. */
export const weekNumber = (date: Date) =>
  Math.floor((date.getTime() + OFFSET_MS - 4 * DAY_MS) / WEEK_MS);

export const isoOfWeek = (week: number, day = 0) =>
  new Date(week * WEEK_MS + (4 + day) * DAY_MS).toISOString().slice(0, 10);

export const weekStartOf = (date: Date): string => isoOfWeek(weekNumber(date));
