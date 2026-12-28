// The issues as the API gives them to clients.
import type { Priority, Prisma, Status } from "@prisma/client";
import type { IssueApiQuery } from "@/app/validationSchema";
import prisma from "@/prisma/client";
import { toIsoDate } from "./dueDate";
import type { LabelColor, LabelDto } from "./issueLabelsConstants";
import { issueOrderBy, issueWhere } from "./issueQuery";

export type IssueUser = {
  id: string;
  name: string | null;
  email: string | null;
  image: string | null;
};

export type IssueDto = {
  id: number;
  groupId: number;
  title: string;
  description: string;
  status: Status;
  priority: Priority;
  /** YYYY-MM-DD */
  dueDate: string | null;
  labels: LabelDto[];
  author: IssueUser;
  assignee: IssueUser | null;
  createdAt: string;
  updatedAt: string;
};

export type IssueListItem = Omit<IssueDto, "description">;

// Named fields only: a whole `User` row must never reach a client.
const userFields = { id: true, name: true, email: true, image: true } as const;

const listFields = {
  id: true,
  groupId: true,
  title: true,
  status: true,
  priority: true,
  dueDate: true,
  createdAt: true,
  updatedAt: true,
  author: { select: userFields },
  assignedToUser: { select: userFields },
  labels: {
    select: { label: { select: { id: true, name: true, color: true } } },
    orderBy: { label: { name: "asc" } },
  },
} satisfies Prisma.IssueSelect;

type Row = Prisma.IssueGetPayload<{ select: typeof listFields }>;

function toListItem({
  assignedToUser,
  labels,
  dueDate,
  createdAt,
  updatedAt,
  ...issue
}: Row): IssueListItem {
  return {
    ...issue,
    dueDate: toIsoDate(dueDate),
    labels: labels.map(({ label }) => ({
      ...label,
      color: label.color as LabelColor,
    })),
    assignee: assignedToUser,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  };
}

export async function listIssues(
  groupId: number,
  query: IssueApiQuery,
  currentUserId: string
): Promise<{
  issues: IssueListItem[];
  total: number;
  page: number;
  limit: number;
}> {
  const { orderBy, dir, page, limit, status, priority, assignee, label, due, q } =
    query;
  const where = issueWhere(
    groupId,
    { status, priority, assignee, label, due, q },
    { currentUserId }
  );
  const [rows, total] = await Promise.all([
    prisma.issue.findMany({
      where,
      orderBy: issueOrderBy(orderBy, dir),
      skip: (page - 1) * limit,
      take: limit,
      select: listFields,
    }),
    prisma.issue.count({ where }),
  ]);
  return { issues: rows.map(toListItem), total, page, limit };
}

export async function readIssue(id: number): Promise<IssueDto | null> {
  const row = await prisma.issue.findUnique({
    where: { id },
    select: { ...listFields, description: true },
  });
  if (!row) return null;
  const { description, ...rest } = row;
  return { ...toListItem(rest), description };
}
