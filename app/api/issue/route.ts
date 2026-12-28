import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { createIssueSchema } from "@/app/validationSchema";
import {
  AccessError,
  apiRoute,
  requireMembership,
  requireUser,
} from "@/lib/access";
import { parseIsoDate } from "@/lib/dueDate";
import { signal } from "@/lib/realtime";
import prisma from "@/prisma/client";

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
