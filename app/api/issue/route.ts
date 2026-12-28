import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import {
  createIssueSchema,
  issueApiQuerySchema,
} from "@/app/validationSchema";
import {
  AccessError,
  apiRoute,
  requireMembership,
  requireUser,
} from "@/lib/access";
import { parseIsoDate } from "@/lib/dueDate";
import { listIssues } from "@/lib/issueRead";
import { UNASSIGNED_VALUE } from "@/lib/labels";
import { ASSIGNEE_ME } from "@/lib/bulkConstants";
import { signal } from "@/lib/realtime";
import prisma from "@/prisma/client";

export const GET = apiRoute(
  async (req) => {
    await requireUser();
    const params = req.nextUrl.searchParams;
    if (params.size !== new Set(params.keys()).size) {
      throw new AccessError(400, "Each filter can be used only once");
    }
    const query = issueApiQuerySchema.parse(Object.fromEntries(params));
    const { user, group } = await requireMembership(query.groupId);

    const { label, assignee } = query;
    if (
      label !== undefined &&
      !(await prisma.label.count({ where: { id: label, groupId: group.id } }))
    ) {
      throw new AccessError(400, "Unknown label");
    }
    if (
      assignee !== undefined &&
      assignee !== ASSIGNEE_ME &&
      assignee !== UNASSIGNED_VALUE &&
      !(await prisma.groupMember.count({
        where: { groupId: group.id, userId: assignee },
      }))
    ) {
      throw new AccessError(400, "Unknown assignee");
    }
    return NextResponse.json(await listIssues(group.id, query, user.id));
  },
  { allowToken: true }
);

export const POST = apiRoute(async (req) => {
  await requireUser();
  const { groupId, dueDate, labelIds, ...content } = createIssueSchema.parse(
    await req.json()
  );
  const { user, group } = await requireMembership(groupId);
  const uniqueLabelIds = Array.from(new Set(labelIds ?? []));

  const issue = await prisma.$transaction(async (tx) => {
    if (uniqueLabelIds.length > 0) {
      const count = await tx.label.count({
        where: { groupId: group.id, id: { in: uniqueLabelIds } },
      });
      if (count !== uniqueLabelIds.length) {
        throw new AccessError(400, "Invalid label");
      }
    }
    try {
      return await tx.issue.create({
        data: {
          ...content,
          groupId: group.id,
          authorId: user.id,
          dueDate: dueDate ? parseIsoDate(dueDate) : null,
          ...(uniqueLabelIds.length > 0 && {
            labels: {
              create: uniqueLabelIds.map((labelId) => ({ labelId })),
            },
          }),
        },
      });
    } catch (error) {
      if (
        uniqueLabelIds.length > 0 &&
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2003"
      ) {
        throw new AccessError(400, "Invalid label");
      }
      throw error;
    }
  });
  signal({ groupId: group.id, issueId: issue.id });

  return NextResponse.json({ issue }, { status: 201 });
}, { allowToken: true });
