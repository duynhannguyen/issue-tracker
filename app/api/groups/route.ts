import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { createGroupSchema } from "@/app/validationSchema";
import { AccessError, apiRoute, requireUser } from "@/lib/access";
import { isDemoUser } from "@/lib/demo";
import { listMyGroups } from "@/lib/groups";
import { signal } from "@/lib/realtime";
import prisma from "@/prisma/client";

export const GET = apiRoute(async () => {
  const user = await requireUser();
  return NextResponse.json({ groups: await listMyGroups(user.id) });
}, { allowToken: true });

export const POST = apiRoute(async (req) => {
  const user = await requireUser();
  if (isDemoUser(user)) {
    throw new AccessError(403, "New groups are turned off in the demo.");
  }
  const { groupName, color } = createGroupSchema.parse(await req.json());

  try {
    const group = await prisma.group.create({
      data: {
        name: groupName,
        color,
        creatorId: user.id,
        members: { create: { userId: user.id, role: "OWNER" } },
      },
    });
    signal({ groupId: group.id, reconnect: [user.id] });
    return NextResponse.json({ group }, { status: 201 });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new AccessError(400, "You already have a group with this name");
    }
    throw error;
  }
});
