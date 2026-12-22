import { NextResponse } from "next/server";
import { apiRoute, requireUser } from "@/lib/access";
import { createConnectToken } from "@/lib/realtime";

/** A ticket for connecting to the socket server. Null when realtime is off. */
export const POST = apiRoute(async () => {
  const user = await requireUser();
  return NextResponse.json({ token: await createConnectToken(user.id) });
});
