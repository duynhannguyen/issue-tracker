import { timingSafeEqual } from "node:crypto";

/** Constant-time check of `Authorization: Bearer <CRON_SECRET>` for Vercel Cron routes. */
export function hasCronSecret(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  // With no secret set, no header may pass. "Bearer undefined" must not match.
  if (!secret) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  return given.length === expected.length && timingSafeEqual(given, expected);
}
