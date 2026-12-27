import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { drainPendingStorageDeletes } from "@/lib/attachments";
import {
  ATTACHMENT_CLEANUP_BATCH_SIZE,
  ATTACHMENT_CLEANUP_MAX_BATCHES,
  ATTACHMENT_PENDING_TTL_MS,
} from "@/lib/attachmentsConstants";
import { hasCronSecret } from "@/lib/cron";
import prisma from "@/prisma/client";

/**
 * Deletes abandoned PENDING uploads older than 24h and drains due keys from
 * `PendingStorageDelete`, retrying any keys that previously failed in R2.
 */
export async function GET(req: Request) {
  if (!hasCronSecret(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const now = new Date();
  const cutoff = new Date(now.getTime() - ATTACHMENT_PENDING_TTL_MS);
  const candidates = await prisma.attachment.findMany({
    where: { status: "PENDING", createdAt: { lt: cutoff } },
    select: { id: true },
    take: ATTACHMENT_CLEANUP_BATCH_SIZE,
  });

  let staleDeleted = 0;
  if (candidates.length > 0) {
    // Atomically delete only rows that are STILL `PENDING` and enqueue their
    // R2 keys in the same transaction so a row that concurrently transitioned
    // to `READY` never loses its file, and failed R2 deletes are retried later.
    staleDeleted = await prisma.$transaction(async (tx) => {
      const deleted = await tx.$queryRaw<{ storageKey: string }[]>`
        DELETE FROM "Attachment"
        WHERE "id" IN (${Prisma.join(candidates.map((row) => row.id))})
          AND "status" = 'PENDING'
        RETURNING "storageKey"
      `;
      if (deleted.length > 0) {
        await tx.pendingStorageDelete.createMany({
          data: deleted.map((row) => ({
            storageKey: row.storageKey,
            deleteAfter: now,
          })),
          skipDuplicates: true,
        });
      }
      return deleted.length;
    });
  }

  const drained = { deleted: 0, failed: 0 };
  for (let batch = 0; batch < ATTACHMENT_CLEANUP_MAX_BATCHES; batch++) {
    const { deleted, failed } = await drainPendingStorageDeletes({
      limit: ATTACHMENT_CLEANUP_BATCH_SIZE,
      now,
    });
    drained.deleted += deleted;
    drained.failed += failed;
    // Failed keys stay due, so the next batch would only try them again.
    if (failed > 0 || deleted < ATTACHMENT_CLEANUP_BATCH_SIZE) break;
  }

  return NextResponse.json({
    deleted: staleDeleted,
    objectsDeleted: drained.deleted,
    objectsFailed: drained.failed,
  });
}
