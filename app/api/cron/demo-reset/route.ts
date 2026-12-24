import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { demoEnabled } from "@/lib/demo";
import { seedDemo } from "@/lib/demoSeed";
import prisma from "@/prisma/client";

/** Vercel Cron calls this once a day with `Authorization: Bearer <CRON_SECRET>`. */
function hasSecret(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  // With no secret set, no header may pass. "Bearer undefined" must not match.
  if (!secret) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function GET(req: Request) {
  if (!demoEnabled()) return new NextResponse(null, { status: 404 });
  if (!hasSecret(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json(await seedDemo(prisma));
}
