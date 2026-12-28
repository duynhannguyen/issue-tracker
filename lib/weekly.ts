import type { Status } from "@prisma/client";
import prisma from "@/prisma/client";
import { parseIsoDate } from "./dueDate";
import { isoOfWeek, weekNumber } from "./week";

export { weekStartOf } from "./week";

const CHART_WEEKS = 8;
const MIN_YEAR = 2000;

export type DoneIssue = { id: number; title: string; doneAt: Date };

export type Weekly = {
  /** Monday of the shown week, as YYYY-MM-DD. */
  start: string;
  end: string;
  previous: string;
  /** Null when the shown week is the current one. */
  next: string | null;
  done: DoneIssue[];
  previousDone: number;
  streak: number;
  /** Oldest first. The last one is the shown week. */
  chart: { start: string; done: number }[];
  newlyAssigned: number;
  /** Numbers about now, so only the current week has them. */
  current: { inProgress: number; notStarted: number } | null;
};

/** The week a link asks for, or the current one if that makes no sense. */
function shownWeek(raw: string | undefined, current: number): number {
  const date = raw ? parseIsoDate(raw) : null;
  if (!date || date.getUTCFullYear() < MIN_YEAR) return current;
  const week = weekNumber(date);
  return week <= current && isoOfWeek(week) === raw ? week : current;
}

/** The user's work in one week. The last status of an issue is what counts. */
export async function getWeekly(
  userId: string,
  rawStart?: string,
  now = new Date(),
): Promise<Weekly> {
  const issues = await prisma.issue.findMany({
    where: {
      assignedToUserId: userId,
      belongToGroup: { members: { some: { userId } } },
    },
    select: {
      id: true,
      title: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      changes: {
        where: {
          OR: [
            { field: "STATUS", newValue: "CLOSED" },
            { field: "ASSIGNEE", newValue: userId },
          ],
        },
        select: { field: true, createdAt: true },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  const current = weekNumber(now);
  const week = shownWeek(rawStart, current);

  const doneByWeek = new Map<number, DoneIssue[]>();
  let newlyAssigned = 0;
  const statuses: Record<Status, number> = {
    OPEN: 0,
    IN_PROGRESS: 0,
    CLOSED: 0,
  };
  for (const issue of issues) {
    statuses[issue.status] += 1;
    const last = (field: "STATUS" | "ASSIGNEE") =>
      issue.changes.findLast((change) => change.field === field)?.createdAt;
    if (weekNumber(last("ASSIGNEE") ?? issue.createdAt) === week) {
      newlyAssigned += 1;
    }
    if (issue.status !== "CLOSED") continue;
    // An issue closed before there was a history has only its last update.
    const doneAt = last("STATUS") ?? issue.updatedAt;
    const key = weekNumber(doneAt);
    const list = doneByWeek.get(key) ?? [];
    list.push({ id: issue.id, title: issue.title, doneAt });
    doneByWeek.set(key, list);
  }

  const doneIn = (n: number) => doneByWeek.get(n)?.length ?? 0;
  // A current week with nothing done yet does not break the streak.
  let from = week === current && doneIn(week) === 0 ? week - 1 : week;
  let streak = 0;
  while (doneIn(from) > 0) {
    streak += 1;
    from -= 1;
  }

  return {
    start: isoOfWeek(week),
    end: isoOfWeek(week, 6),
    previous: isoOfWeek(week - 1),
    next: week < current ? isoOfWeek(week + 1) : null,
    done: (doneByWeek.get(week) ?? []).sort(
      (a, b) => b.doneAt.getTime() - a.doneAt.getTime() || b.id - a.id,
    ),
    previousDone: doneIn(week - 1),
    streak,
    chart: Array.from({ length: CHART_WEEKS }, (_, i) => {
      const n = week - CHART_WEEKS + 1 + i;
      return { start: isoOfWeek(n), done: doneIn(n) };
    }),
    newlyAssigned,
    current:
      week === current
        ? { inProgress: statuses.IN_PROGRESS, notStarted: statuses.OPEN }
        : null,
  };
}
