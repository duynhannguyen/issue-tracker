import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { createLabelSchema } from "@/app/validationSchema";
import { AccessError, apiRoute, requireMembership } from "@/lib/access";
import { MAX_LABELS_PER_GROUP } from "@/lib/issueLabelsConstants";
import { canManageLabels } from "@/lib/permissions";
import { signal } from "@/lib/realtime";
import prisma from "@/prisma/client";

type Context = { params: Promise<{ groupId: string }> };

const labelSelect = { id: true, name: true, color: true } as const;

export const GET = apiRoute<Context>(async (_req, { params }) => {
  const { group } = await requireMembership((await params).groupId);
  const labels = await prisma.label.findMany({
    where: { groupId: group.id },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: labelSelect,
  });
  return NextResponse.json({ labels });
}, { allowToken: true });

export const POST = apiRoute<Context>(async (req, { params }) => {
  const { group, actor } = await requireMembership((await params).groupId);
  if (!canManageLabels(actor)) {
    throw new AccessError(403, "You can't manage labels");
  }
  const { name, color } = createLabelSchema.parse(await req.json());

  let label;
  try {
    label = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Group" WHERE "id" = ${group.id} FOR UPDATE`;
      const count = await tx.label.count({ where: { groupId: group.id } });
      if (count >= MAX_LABELS_PER_GROUP) {
        throw new AccessError(
          400,
          `A group can have up to ${MAX_LABELS_PER_GROUP} labels`
        );
      }
      const duplicate = await tx.label.findFirst({
        where: {
          groupId: group.id,
          name: { equals: name, mode: "insensitive" },
        },
        select: { id: true },
      });
      if (duplicate) {
        throw new AccessError(409, "A label with this name already exists");
      }
      return tx.label.create({
        data: { groupId: group.id, name, color },
        select: labelSelect,
      });
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new AccessError(409, "A label with this name already exists");
    }
    throw error;
  }

  signal({ groupId: group.id });
  return NextResponse.json({ label }, { status: 201 });
});
