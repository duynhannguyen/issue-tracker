import { NextResponse } from "next/server";
import { drainPendingStorageDeletes } from "@/lib/attachments";
import { hasCronSecret } from "@/lib/cron";
import { demoEnabled } from "@/lib/demo";
import { seedDemo } from "@/lib/demoSeed";
import prisma from "@/prisma/client";

export const maxDuration = 60;

/** Vercel Cron calls this once a day with `Authorization: Bearer <CRON_SECRET>`. */
export async function GET(req: Request) {
  if (!demoEnabled()) return new NextResponse(null, { status: 404 });
  if (!hasCronSecret(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const result = await seedDemo(prisma);
  await drainPendingStorageDeletes();
  return NextResponse.json(result);
}
