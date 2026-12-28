import { NextResponse } from "next/server";
import { apiRoute, requireMembership } from "@/lib/access";
import { listMembers } from "@/lib/groups";

type Context = { params: Promise<{ groupId: string }> };

export const GET = apiRoute<Context>(async (_req, { params }) => {
  const { group } = await requireMembership((await params).groupId);
  return NextResponse.json({ members: await listMembers(group.id) });
}, { allowToken: true });
