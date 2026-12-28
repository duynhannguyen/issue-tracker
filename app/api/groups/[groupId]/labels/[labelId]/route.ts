import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { updateLabelSchema } from "@/app/validationSchema";
import {
  AccessError,
  apiRoute,
  parseId,
  requireMembership,
} from "@/lib/access";
import { canManageLabels } from "@/lib/permissions";
import { signal } from "@/lib/realtime";
import prisma from "@/prisma/client";

type Context = { params: Promise<{ groupId: string; labelId: string }> };

const labelSelect = { id: true, name: true, color: true } as const;

function parseLabelId(raw: string): number {
  const id = parseId(raw);
  if (!id) throw new AccessError(404, "Not found");
  return id;
}

export const PATCH = apiRoute<Context>(async (req, { params }) => {
  const { groupId, labelId } = await params;
  const { group, actor } = await requireMembership(groupId);
  if (!canManageLabels(actor)) {
    throw new AccessError(403, "You can't manage labels");
  }
  const id = parseLabelId(labelId);
  const data = updateLabelSchema.parse(await req.json());

  let result;
  try {
    result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Group" WHERE "id" = ${group.id} FOR UPDATE`;
      const existing = await tx.label.findFirst({
        where: { id, groupId: group.id },
        select: labelSelect,
      });
      if (!existing) throw new AccessError(404, "Not found");

      const nextName = data.name ?? existing.name;
      const nextColor = data.color ?? existing.color;
      if (nextName === existing.name && nextColor === existing.color) {
        return { label: existing, changed: false };
      }

      if (data.name !== undefined && data.name !== existing.name) {
        const duplicate = await tx.label.findFirst({
          where: {
            groupId: group.id,
            id: { not: id },
            name: { equals: data.name, mode: "insensitive" },
          },
          select: { id: true },
        });
        if (duplicate) {
          throw new AccessError(409, "A label with this name already exists");
        }
      }

      const label = await tx.label.update({
        where: { id },
        data: { name: nextName, color: nextColor },
        select: labelSelect,
      });
      return { label, changed: true };
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") {
        throw new AccessError(409, "A label with this name already exists");
      }
      if (error.code === "P2025") {
        throw new AccessError(404, "Not found");
      }
    }
    throw error;
  }

  if (result.changed) signal({ groupId: group.id });
  return NextResponse.json({ label: result.label });
});

export const DELETE = apiRoute<Context>(async (_req, { params }) => {
  const { groupId, labelId } = await params;
  const { group, actor } = await requireMembership(groupId);
  if (!canManageLabels(actor)) {
    throw new AccessError(403, "You can't manage labels");
  }
  const id = parseLabelId(labelId);

  const deleted = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Group" WHERE "id" = ${group.id} FOR UPDATE`;
    return tx.label.deleteMany({
      where: { id, groupId: group.id },
    });
  });
  if (deleted.count === 0) throw new AccessError(404, "Not found");

  signal({ groupId: group.id });
  return NextResponse.json({});
});
