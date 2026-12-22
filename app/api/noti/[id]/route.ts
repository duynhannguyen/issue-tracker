import { NextResponse } from "next/server";
import { AccessError, apiRoute, parseId, requireUser } from "@/lib/access";
import { visibleTo } from "@/lib/notifications";
import prisma from "@/prisma/client";

type Context = { params: Promise<{ id: string }> };

/** Marks a notification as read. */
export const PATCH = apiRoute<Context>(async (_req, { params }) => {
  const user = await requireUser();
  const id = parseId((await params).id);
  const { count } = id
    ? await prisma.issueNoti.updateMany({
        where: { id, ...visibleTo(user.id) },
        data: { markAsRead: true },
      })
    : { count: 0 };
  if (count === 0) throw new AccessError(404, "Not found");
  return NextResponse.json({});
});
