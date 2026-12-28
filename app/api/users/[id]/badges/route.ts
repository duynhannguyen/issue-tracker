import { NextResponse } from "next/server";
import { AccessError, apiRoute, requireUser } from "@/lib/access";
import { canViewUserBadges, getUserBadgeSummary } from "@/lib/badges";

export const GET = apiRoute<{ params: Promise<{ id: string }> }>(
  async (_req, { params }) => {
    const viewer = await requireUser();
    const { id } = await params;
    if (!id || id.includes("\u0000")) {
      throw new AccessError(404, "Not found");
    }
    const allowed = await canViewUserBadges(viewer.id, id);
    if (!allowed) {
      throw new AccessError(404, "Not found");
    }
    const summary = await getUserBadgeSummary(id);
    return NextResponse.json(summary);
  },
);
