import { NextResponse } from "next/server";
import { markReadSchema } from "@/app/validationSchema";
import { apiRoute, requireUser } from "@/lib/access";
import { listNotifications, markRead } from "@/lib/notifications";

export const GET = apiRoute(async () => {
  const user = await requireUser();
  return NextResponse.json(await listNotifications(user.id));
});

/** Marks the caller's notifications as read: of one issue, or all of them. */
export const PATCH = apiRoute(async (req) => {
  const user = await requireUser();
  const body = markReadSchema.parse(await req.json());
  await markRead(user.id, "issueId" in body ? body.issueId : undefined);
  return NextResponse.json({});
});
