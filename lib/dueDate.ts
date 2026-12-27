// The browser uses this file too, so it only imports types from Prisma.
import type { Status } from "@prisma/client";

export const DUE_SOON_DAYS = 3;
export const MIN_DUE_DATE_YEAR = 1900;
export const DUE_FILTERS = ["overdue", "soon", "none"] as const;
export type DueFilter = (typeof DUE_FILTERS)[number];
export type DueDateState = "none" | "overdue" | "soon" | "upcoming" | "done";

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 86_400_000;

const monthDayFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

const fullDateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

export function parseIsoDate(value: string): Date | null {
  if (!ISO_DATE_PATTERN.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

export function toIsoDate(date: Date | null | undefined): string | null {
  if (!date) return null;
  return date.toISOString().slice(0, 10);
}

export function todayIsoUtc(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function addDaysIso(isoDate: string, days: number): string {
  const date = parseIsoDate(isoDate);
  if (!date) {
    throw new Error(`Invalid ISO date: ${isoDate}`);
  }
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function getDueDateState(
  dueDate: string | null,
  status: Status,
  todayIso: string = todayIsoUtc()
): DueDateState {
  if (!dueDate) return "none";
  if (status === "CLOSED") return "done";
  if (dueDate < todayIso) return "overdue";
  if (dueDate <= addDaysIso(todayIso, DUE_SOON_DAYS)) return "soon";
  return "upcoming";
}

export function formatCalendarDate(isoDate: string): string {
  const date = parseIsoDate(isoDate);
  if (!date) return isoDate;
  return fullDateFormatter.format(date);
}

export function formatDueDate(
  dueDate: string,
  { status, todayIso = todayIsoUtc() }: { status?: Status; todayIso?: string } = {}
): string {
  const due = parseIsoDate(dueDate);
  const today = parseIsoDate(todayIso);
  if (!due || !today) return dueDate;

  if (status !== "CLOSED") {
    const diffDays = Math.round((due.getTime() - today.getTime()) / MS_PER_DAY);
    if (diffDays < 0) return `${-diffDays}d overdue`;
    if (diffDays === 0) return "Today";
    if (diffDays === 1) return "Tomorrow";
  }

  return due.getUTCFullYear() === today.getUTCFullYear()
    ? monthDayFormatter.format(due)
    : fullDateFormatter.format(due);
}
