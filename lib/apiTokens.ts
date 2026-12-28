// This file must not import `./access` at run time: `access.ts` imports it.
import type { ApiToken } from "@prisma/client";
import { createHash, randomBytes } from "node:crypto";
import prisma from "@/prisma/client";
import type { CurrentUser } from "./access";
import {
  type ApiTokenDto,
  LAST_USED_INTERVAL_MS,
  TOKEN_PREFIX,
  type TokenState,
} from "./apiTokensConstants";
import { demoEnabled, isDemoUser } from "./demo";

export type TokenAuth = { user: CurrentUser; expiresAt: Date };

export function generateToken(): string {
  return TOKEN_PREFIX + randomBytes(32).toString("base64url");
}

/** A token is random enough that one fast hash protects it. */
export function hashToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

/** The user behind a token, or null when it is unknown, expired or revoked. */
export async function authenticateApiToken(
  raw: string,
  now = new Date()
): Promise<TokenAuth | null> {
  const token = await prisma.apiToken.findUnique({
    where: { tokenHash: hashToken(raw) },
    include: {
      user: { select: { id: true, name: true, email: true, image: true } },
    },
  });
  if (!token || token.revokedAt || token.expiresAt <= now) return null;
  if (isDemoUser(token.user) && !demoEnabled()) return null;

  // The condition is in the write too, so parallel requests write only once.
  const stale = new Date(now.getTime() - LAST_USED_INTERVAL_MS);
  if (!token.lastUsedAt || token.lastUsedAt < stale) {
    await prisma.apiToken.updateMany({
      where: {
        id: token.id,
        OR: [{ lastUsedAt: null }, { lastUsedAt: { lt: stale } }],
      },
      data: { lastUsedAt: now },
    });
  }
  return { user: token.user, expiresAt: token.expiresAt };
}

export function tokenState(
  token: { expiresAt: Date; revokedAt: Date | null },
  now = new Date()
): TokenState {
  if (token.revokedAt) return "revoked";
  return token.expiresAt <= now ? "expired" : "active";
}

/** What a client may see of a token. The hash stays on the server. */
export function toApiTokenDto(row: ApiToken, now = new Date()): ApiTokenDto {
  return {
    id: row.id,
    name: row.name,
    preview: row.preview,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
    state: tokenState(row, now),
  };
}

export async function listApiTokens(
  userId: string,
  now = new Date()
): Promise<ApiTokenDto[]> {
  const rows = await prisma.apiToken.findMany({
    where: { userId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  return rows.map((row) => toApiTokenDto(row, now));
}
