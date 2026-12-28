import { NextResponse } from "next/server";
import { createTokenSchema } from "@/app/validationSchema";
import { AccessError, apiRoute, requireUser } from "@/lib/access";
import {
  generateToken,
  hashToken,
  listApiTokens,
  toApiTokenDto,
} from "@/lib/apiTokens";
import {
  MAX_ACTIVE_TOKENS,
  TOKEN_PREVIEW_LENGTH,
} from "@/lib/apiTokensConstants";
import { isDemoUser } from "@/lib/demo";
import prisma from "@/prisma/client";

// These routes take a session only: a token must not make or revoke tokens.

export const GET = apiRoute(async () => {
  const user = await requireUser();
  return NextResponse.json({ tokens: await listApiTokens(user.id) });
});

export const POST = apiRoute(async (req) => {
  const user = await requireUser();
  // Everyone can sign in to the demo, so its tokens would be public.
  if (isDemoUser(user)) {
    throw new AccessError(403, "API tokens are turned off in the demo.");
  }
  const { name, expiresInDays } = createTokenSchema.parse(await req.json());
  const secret = generateToken();

  const row = await prisma.$transaction(async (tx) => {
    // The lock makes parallel requests count one after the other.
    await tx.$queryRaw`SELECT "id" FROM "users" WHERE "id" = ${user.id} FOR NO KEY UPDATE`;
    const active = await tx.apiToken.count({
      where: {
        userId: user.id,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
    });
    if (active >= MAX_ACTIVE_TOKENS) {
      throw new AccessError(
        409,
        `You can have ${MAX_ACTIVE_TOKENS} active tokens. Revoke one first.`
      );
    }
    return tx.apiToken.create({
      data: {
        userId: user.id,
        name,
        tokenHash: hashToken(secret),
        preview: secret.slice(0, TOKEN_PREVIEW_LENGTH),
        expiresAt: new Date(Date.now() + expiresInDays * 86_400_000),
      },
    });
  });

  return NextResponse.json(
    { token: toApiTokenDto(row), secret },
    { status: 201, headers: { "Cache-Control": "no-store" } }
  );
});
