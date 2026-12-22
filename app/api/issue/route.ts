import { NextResponse } from "next/server";
import { createIssueSchema } from "@/app/validationSchema";
import { apiRoute, requireMembership, requireUser } from "@/lib/access";
import prisma from "@/prisma/client";

export const POST = apiRoute(async (req) => {
  await requireUser();
  const { groupId, ...content } = createIssueSchema.parse(await req.json());
  const { user, group } = await requireMembership(groupId);

  const issue = await prisma.issue.create({
    data: { ...content, groupId: group.id, authorId: user.id },
  });

  return NextResponse.json({ issue }, { status: 201 });
});
