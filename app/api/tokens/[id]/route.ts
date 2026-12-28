import { NextResponse } from "next/server";
import { AccessError, apiRoute, requireUser } from "@/lib/access";
import { toApiTokenDto } from "@/lib/apiTokens";
import prisma from "@/prisma/client";

type Context = { params: Promise<{ id: string }> };

const notFound = () => new AccessError(404, "Not found");

/** Revokes the token. The row stays, so the list can show what happened. */
export const DELETE = apiRoute<Context>(async (_req, { params }) => {
  const user = await requireUser();
  const { id } = await params;
  // Postgres cannot look for the NUL character.
  if (id.includes("\u0000")) throw notFound();

  // A second revoke matches nothing, so the first time is kept.
  await prisma.apiToken.updateMany({
    where: { id, userId: user.id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  const row = await prisma.apiToken.findFirst({
    where: { id, userId: user.id },
  });
  if (!row) throw notFound();
  return NextResponse.json({ token: toApiTokenDto(row) });
});
