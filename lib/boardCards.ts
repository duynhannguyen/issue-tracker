// The browser uses this file too, so it only imports types.
import type { Priority, Status } from "@prisma/client";
import { PRIORITIES } from "./labels";

/** The most cards a column shows. The column header has the true total. */
export const BOARD_LIMIT = 30;

export type BoardIssue = {
  id: number;
  title: string;
  status: Status;
  priority: Priority;
  /** Whether the person may change the status. The server checks again. */
  canMove: boolean;
  assignee: {
    name: string | null;
    email: string | null;
    image: string | null;
  } | null;
};

export type BoardColumn = {
  status: Status;
  issues: BoardIssue[];
  /** All issues with this status, also those the column does not show. */
  total: number;
};

/** High priority first, then the newest. Ids grow with time. */
export function compareBoardIssues(a: BoardIssue, b: BoardIssue): number {
  return (
    PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority) ||
    b.id - a.id
  );
}

/**
 * The columns after a card moved to another status. Gives back the same array
 * when nothing moves.
 */
export function moveIssue(
  columns: BoardColumn[],
  issueId: number,
  to: Status
): BoardColumn[] {
  const card = columns
    .flatMap((column) => column.issues)
    .find((issue) => issue.id === issueId);
  if (!card || card.status === to) return columns;

  return columns.map((column) => {
    if (column.status === card.status) {
      return {
        ...column,
        issues: column.issues.filter((issue) => issue.id !== issueId),
        total: column.total - 1,
      };
    }
    if (column.status === to) {
      return {
        ...column,
        issues: [...column.issues, { ...card, status: to }].sort(
          compareBoardIssues
        ),
        total: column.total + 1,
      };
    }
    return column;
  });
}
