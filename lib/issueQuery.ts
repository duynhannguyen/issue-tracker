import type { Priority, Prisma, Status } from "@prisma/client";
import { ASSIGNEE_ME } from "./bulkConstants";
import {
  addDaysIso,
  DUE_FILTERS,
  DUE_SOON_DAYS,
  type DueFilter,
  parseIsoDate,
  todayIsoUtc,
} from "./dueDate";
import { parseId } from "./id";
import { PRIORITIES, STATUSES, UNASSIGNED_VALUE } from "./labels";

export const PAGE_SIZE = 10;
export const MAX_SEARCH_LENGTH = 100;

export const SORT_FIELDS = [
  "title",
  "priority",
  "status",
  "dueDate",
  "createdAt",
] as const;
export const DIRECTIONS = ["asc", "desc"] as const;

export type SortField = (typeof SORT_FIELDS)[number];

export type IssueFilter = {
  status?: Status;
  priority?: Priority;
  assignee?: string;
  label?: number;
  due?: DueFilter;
  /** Text to look for in the title and the description. */
  q?: string;
};

export type IssueListQuery = IssueFilter & {
  orderBy: SortField;
  dir: "asc" | "desc";
  page: number;
  view: "list" | "board";
};

const DEFAULTS: IssueListQuery = {
  status: undefined,
  priority: undefined,
  assignee: undefined,
  label: undefined,
  due: undefined,
  orderBy: "createdAt",
  dir: "desc",
  page: 1,
  q: undefined,
  view: "list",
};

const parseAssignee = (text: string): string | undefined => {
  if (text.includes("\u0000")) return undefined;
  return text.trim() || undefined;
};

/** Reads the URL. Anything we don't recognize becomes the default. */
export function parseIssueQuery(
  raw: Record<string, string | string[] | undefined>
): IssueListQuery {
  const page = typeof raw.page === "string" ? parseId(raw.page) : null;
  const label = typeof raw.label === "string" ? parseId(raw.label) : null;
  return {
    status: STATUSES.find((s) => s === raw.status),
    priority: PRIORITIES.find((p) => p === raw.priority),
    assignee:
      typeof raw.assignee === "string" ? parseAssignee(raw.assignee) : undefined,
    label: label ?? undefined,
    due: DUE_FILTERS.find((d) => d === raw.due),
    orderBy: SORT_FIELDS.find((f) => f === raw.orderBy) ?? DEFAULTS.orderBy,
    dir: DIRECTIONS.find((d) => d === raw.dir) ?? DEFAULTS.dir,
    page: page ?? DEFAULTS.page,
    q: typeof raw.q === "string" ? searchText(raw.q) : undefined,
    view: raw.view === "board" ? "board" : "list",
  };
}

// Postgres cannot search for the NUL letter, and it would answer with an error.
const searchText = (text: string): string | undefined =>
  // `Array.from` counts letters, not code units, so no letter is cut in half.
  Array.from(text.replaceAll("\u0000", "").trim())
    .slice(0, MAX_SEARCH_LENGTH)
    .join("")
    .trim() || undefined;

/** The link to the same list with `change` applied. Empty for the default list. */
export function issueQueryString(
  query: IssueListQuery,
  change: Partial<IssueListQuery>
): string {
  const next = { ...query, ...change };
  const params = new URLSearchParams();
  if (next.status) params.set("status", next.status);
  if (next.priority) params.set("priority", next.priority);
  if (next.assignee) params.set("assignee", next.assignee);
  if (next.label !== undefined) params.set("label", String(next.label));
  if (next.due) params.set("due", next.due);
  if (next.orderBy !== DEFAULTS.orderBy || next.dir !== DEFAULTS.dir) {
    params.set("orderBy", next.orderBy);
    params.set("dir", next.dir);
  }
  if (next.q) params.set("q", next.q);
  if (next.view !== DEFAULTS.view) params.set("view", next.view);
  if (next.page !== DEFAULTS.page) params.set("page", String(next.page));
  const text = params.toString();
  return text && `?${text}`;
}

/** True when any filter besides status is active. */
export function hasActiveFilters(query: IssueFilter): boolean {
  return Boolean(
    query.q ||
      query.priority ||
      query.assignee ||
      query.label !== undefined ||
      query.due
  );
}

export function clampPage(page: number, itemCount: number): number {
  const lastPage = Math.max(1, Math.ceil(itemCount / PAGE_SIZE));
  return Math.min(Math.max(1, page), lastPage);
}

/** Escapes `\`, `%` and `_`, which `LIKE` reads as wildcards. */
const escapeLike = (text: string) => text.replace(/[\\%_]/g, "\\$&");

/** The issues of one group, narrowed by status, filters, and search text. */
export function issueWhere(
  groupId: number,
  filter: IssueFilter,
  ctx: { currentUserId?: string; now?: Date } = {}
): Prisma.IssueWhereInput {
  const conditions: Prisma.IssueWhereInput[] = [];

  if (filter.status) {
    conditions.push({ status: filter.status });
  }
  if (filter.priority) {
    conditions.push({ priority: filter.priority });
  }
  if (filter.assignee === UNASSIGNED_VALUE) {
    conditions.push({ assignedToUserId: null });
  } else if (filter.assignee === ASSIGNEE_ME) {
    conditions.push(
      ctx.currentUserId
        ? { assignedToUserId: ctx.currentUserId }
        : { id: -1 }
    );
  } else if (filter.assignee) {
    conditions.push({ assignedToUserId: filter.assignee });
  }
  if (filter.label !== undefined) {
    conditions.push({ labels: { some: { labelId: filter.label } } });
  }
  if (filter.due === "none") {
    conditions.push({ dueDate: null });
  } else if (filter.due === "overdue" || filter.due === "soon") {
    const todayIso = todayIsoUtc(ctx.now);
    const todayDate = parseIsoDate(todayIso)!;
    if (filter.due === "overdue") {
      conditions.push({
        status: { not: "CLOSED" },
        dueDate: { lt: todayDate },
      });
    } else {
      const soonEndDate = parseIsoDate(addDaysIso(todayIso, DUE_SOON_DAYS))!;
      conditions.push({
        status: { not: "CLOSED" },
        dueDate: { gte: todayDate, lte: soonEndDate },
      });
    }
  }
  if (filter.q) {
    const contains = {
      contains: escapeLike(filter.q),
      mode: "insensitive" as const,
    };
    conditions.push({
      OR: [{ title: contains }, { description: contains }],
    });
  }

  return conditions.length > 0 ? { groupId, AND: conditions } : { groupId };
}

/** Sort order for the issue list; undated issues always come last. */
export function issueOrderBy(
  orderBy: SortField,
  dir: "asc" | "desc"
): Prisma.IssueOrderByWithRelationInput[] {
  if (orderBy === "dueDate") {
    return [{ dueDate: { sort: dir, nulls: "last" } }, { id: "desc" }];
  }
  return [{ [orderBy]: dir }, { id: "desc" }];
}
