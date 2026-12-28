import { NextResponse } from "next/server";
import { apiRoute, requireIssue } from "@/lib/access";
import { listActivity, parseLimit } from "@/lib/activity";

type Context = { params: Promise<{ id: string }> };

export const GET = apiRoute<Context>(async (req, { params }) => {
  const { issue, actor } = await requireIssue((await params).id);
  const limit = parseLimit(req.nextUrl.searchParams.get("limit"));
  return NextResponse.json(
    await listActivity({ issueId: issue.id, actor, limit })
  );
}, { allowToken: true });
