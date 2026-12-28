// Limits and shapes of personal access tokens. This file imports nothing, so the
// browser can use it.

export const TOKEN_PREFIX = "trk_";
export const TOKEN_PREVIEW_LENGTH = 8;
export const MAX_TOKEN_NAME_LENGTH = 50;
export const MAX_ACTIVE_TOKENS = 10;
export const TOKEN_LIFETIMES_DAYS = [30, 90, 365] as const;
export const DEFAULT_TOKEN_LIFETIME_DAYS = 90;
export const LAST_USED_INTERVAL_MS = 60_000;

export type TokenState = "active" | "expired" | "revoked";

export type ApiTokenDto = {
  id: string;
  name: string;
  preview: string;
  createdAt: string;
  expiresAt: string;
  lastUsedAt: string | null;
  state: TokenState;
};
