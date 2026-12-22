import { NextResponse } from "next/server";
import { apiRoute, requireUser } from "@/lib/access";
import { visibleTo } from "@/lib/notifications";
import prisma from "@/prisma/client";

export const GET = apiRoute(async () => {
  const user = await requireUser();
  const notifications = await prisma.issueNoti.findMany({
    where: visibleTo(user.id),
    orderBy: { time: "desc" },
    take: 10,
  });
  return NextResponse.json(notifications);
});
