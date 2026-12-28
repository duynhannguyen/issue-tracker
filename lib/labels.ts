// The browser uses this file too, so it only imports types.
import type { IssueField, Priority, Status } from "@prisma/client";
import { formatCalendarDate } from "./dueDate";
import type { NotificationDto } from "./notifications";

export const STATUSES = ["OPEN", "IN_PROGRESS", "CLOSED"] as const;
export const PRIORITIES = ["HIGH", "MEDIUM", "LOW"] as const;
/** Sentinel value for Radix Select items representing no assignee. */
export const UNASSIGNED_VALUE = "unassigned";

export const STATUS_LABELS: Record<Status, string> = {
  OPEN: "Open",
  IN_PROGRESS: "In progress",
  CLOSED: "Closed",
};

/** Radix color names. */
export const STATUS_COLORS = {
  OPEN: "blue",
  IN_PROGRESS: "violet",
  CLOSED: "green",
} as const satisfies Record<Status, string>;

export const PRIORITY_LABELS: Record<Priority, string> = {
  HIGH: "High",
  MEDIUM: "Medium",
  LOW: "Low",
};

/** A history entry, to read after the name of the person who made it. */
export function changeText({
  field,
  oldValue,
  newValue,
}: {
  field: IssueField;
  oldValue: string | null;
  newValue: string | null;
}): string {
  switch (field) {
    case "TITLE":
      return `changed the title from "${oldValue}" to "${newValue}"`;
    case "DESCRIPTION":
      return "edited the description";
    case "STATUS":
      return `changed status from ${STATUS_LABELS[oldValue as Status]} to ${STATUS_LABELS[newValue as Status]}`;
    case "PRIORITY":
      return `changed priority from ${PRIORITY_LABELS[oldValue as Priority]} to ${PRIORITY_LABELS[newValue as Priority]}`;
    case "ASSIGNEE":
      // Here the values are names, not ids.
      if (!newValue) return `unassigned ${oldValue}`;
      if (!oldValue) return `assigned this to ${newValue}`;
      return `changed the assignee from ${oldValue} to ${newValue}`;
    case "DUE_DATE":
      if (!newValue) return "removed the due date";
      if (!oldValue) return `set due date to ${formatCalendarDate(newValue)}`;
      return `changed due date from ${formatCalendarDate(oldValue)} to ${formatCalendarDate(newValue)}`;
  }
}

export function notificationText(n: NotificationDto): string {
  const title = `"${n.issueTitle}"`;
  switch (n.kind) {
    case "COMMENT":
      if (n.reason === "MENTION") {
        return `${n.actorName} mentioned you in ${title}`;
      }
      if (n.reason === "REPLY") return `${n.actorName} replied in ${title}`;
      return `${n.actorName} commented on ${title}`;
    case "STATUS":
      return `${n.actorName} changed ${title} to ${STATUS_LABELS[n.status]}`;
    case "ASSIGNEE":
      if (n.assignedToYou) return `${n.actorName} assigned you to ${title}`;
      if (!n.assigneeName) return `${n.actorName} unassigned ${title}`;
      return `${n.actorName} assigned ${title} to ${n.assigneeName}`;
  }
}
