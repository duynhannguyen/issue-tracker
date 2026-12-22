import type { Status } from "@prisma/client";
import { parseId } from "./id";

export const PAGE_SIZE = 10;

const STATUSES = ["OPEN", "IN_PROGRESS", "CLOSED"] as const satisfies Status[];
const SORT_FIELDS = ["title", "priority", "status", "createdAt"] as const;
const DIRECTIONS = ["asc", "desc"] as const;

export type SortField = (typeof SORT_FIELDS)[number];

export type IssueListQuery = {
  status?: Status;
  orderBy: SortField;
  dir: "asc" | "desc";
  page: number;
};

const DEFAULTS: IssueListQuery = {
  status: undefined,
  orderBy: "createdAt",
  dir: "desc",
  page: 1,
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
  };
}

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
  if (next.page !== DEFAULTS.page) params.set("page", String(next.page));
  const text = params.toString();
  return text && `?${text}`;
}

export function clampPage(page: number, itemCount: number): number {
  const lastPage = Math.max(1, Math.ceil(itemCount / PAGE_SIZE));
  return Math.min(Math.max(1, page), lastPage);
}
