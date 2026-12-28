import { NextResponse } from "next/server";
import { apiRoute, getTokenAuth, requireUser } from "@/lib/access";

export const GET = apiRoute(
  async () => {
    const { id, name, email } = await requireUser();
    return NextResponse.json({
      user: { id, name, email },
      expiresAt: getTokenAuth()?.expiresAt ?? null,
    });
  },
  { allowToken: true }
);
