import type { Prisma, Status } from "@prisma/client";
import { parseId } from "./id";
import { STATUSES } from "./labels";

export const PAGE_SIZE = 10;
export const MAX_SEARCH_LENGTH = 100;

const SORT_FIELDS = ["title", "priority", "status", "createdAt"] as const;
const DIRECTIONS = ["asc", "desc"] as const;

export type SortField = (typeof SORT_FIELDS)[number];

export type IssueListQuery = {
  status?: Status;
  orderBy: SortField;
  dir: "asc" | "desc";
  page: number;
  /** Text to look for in the title and the description. */
  q?: string;
  view: "list" | "board";
};

const DEFAULTS: IssueListQuery = {
  status: undefined,
  orderBy: "createdAt",
  dir: "desc",
  page: 1,
  q: undefined,
  view: "list",
};

/** Reads the URL. Anything we don't recognize becomes the default. */
export function parseIssueQuery(
  raw: Record<string, string | string[] | undefined>
): IssueListQuery {
  const page = typeof raw.page === "string" ? parseId(raw.page) : null;
  return {
    status: STATUSES.find((s) => s === raw.status),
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

export function clampPage(page: number, itemCount: number): number {
  const lastPage = Math.max(1, Math.ceil(itemCount / PAGE_SIZE));
  return Math.min(Math.max(1, page), lastPage);
}

/** Escapes `\`, `%` and `_`, which `LIKE` reads as wildcards. */
const escapeLike = (text: string) => text.replace(/[\\%_]/g, "\\$&");

/** The issues of one group, narrowed by status and by the search text. */
export function issueWhere(
  groupId: number,
  { status, q }: { status?: Status; q?: string }
): Prisma.IssueWhereInput {
  const contains = q && {
    contains: escapeLike(q),
    mode: "insensitive" as const,
  };
  return {
    groupId,
    status,
    ...(contains && {
      OR: [{ title: contains }, { description: contains }],
    }),
  };
}
