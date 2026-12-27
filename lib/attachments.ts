import { randomUUID } from "node:crypto";
import type { AttachmentStatus } from "@prisma/client";
import { after } from "next/server";
import prisma from "@/prisma/client";
import { AccessError } from "./access";
import {
  ATTACHMENT_CLEANUP_BATCH_SIZE,
  ATTACHMENT_PENDING_DELETE_GRACE_MS,
  MAX_FILE_SIZE_BYTES,
  MAX_FILE_SIZE_LABEL,
} from "./attachmentsConstants";
import type { Tx } from "./issues";
import { copyObject, deleteObjects, headObject, isStorageEnabled } from "./storage";

export type QueuedStorageDelete = {
  readyKeys: string[];
  pendingKeys: string[];
};

/**
 * Records deleted attachment keys in `PendingStorageDelete` inside the caller's
 * DB transaction so objects are never orphaned if R2 fails transiently or if a
 * presigned PUT lands after the DB row is deleted.
 */
export async function enqueueStorageDeletes(
  tx: Tx,
  rows: { storageKey: string; status: AttachmentStatus }[],
  now: Date = new Date()
): Promise<QueuedStorageDelete> {
  const readyKeys: string[] = [];
  const pendingKeys: string[] = [];
  const pendingDeleteAfter = new Date(
    now.getTime() + ATTACHMENT_PENDING_DELETE_GRACE_MS
  );
  const data: { storageKey: string; deleteAfter: Date }[] = [];

  for (const row of rows) {
    if (!row.storageKey) continue;
    if (row.status === "PENDING") {
      pendingKeys.push(row.storageKey);
      data.push({ storageKey: row.storageKey, deleteAfter: pendingDeleteAfter });
    } else {
      readyKeys.push(row.storageKey);
      data.push({ storageKey: row.storageKey, deleteAfter: now });
    }
  }

  if (data.length > 0) {
    await tx.pendingStorageDelete.createMany({ data, skipDuplicates: true });
  }

  return { readyKeys, pendingKeys };
}

/**
 * Deletes due `PendingStorageDelete` keys from R2 and removes only the keys R2
 * confirmed deleted. Failed keys remain queued for the next cron run.
 */
export async function drainPendingStorageDeletes({
  keys,
  limit = ATTACHMENT_CLEANUP_BATCH_SIZE,
  now = new Date(),
}: {
  keys?: string[];
  limit?: number;
  now?: Date;
} = {}): Promise<{ deleted: number; failed: number }> {
  if (!isStorageEnabled()) return { deleted: 0, failed: 0 };

  const due = await prisma.pendingStorageDelete.findMany({
    where: {
      deleteAfter: { lte: now },
      ...(keys ? { storageKey: { in: keys } } : {}),
    },
    select: { storageKey: true },
    orderBy: { deleteAfter: "asc" },
    take: limit,
  });
  if (due.length === 0) return { deleted: 0, failed: 0 };

  const targetKeys = due.map((row) => row.storageKey);
  const { deleted, failed } = await deleteObjects(targetKeys);
  if (deleted.length > 0) {
    await prisma.pendingStorageDelete.deleteMany({
      where: { storageKey: { in: deleted } },
    });
  }
  return { deleted: deleted.length, failed: failed.length };
}

/**
 * Schedules immediate R2 cleanup after commit:
 * - READY keys are drained and removed from the queue once R2 confirms deletion.
 * - PENDING keys are deleted best-effort now, while their queue rows remain
 *   until after the presigned PUT TTL so late-arriving PUTs are still swept.
 */
export function scheduleStorageDelete(queued: QueuedStorageDelete): void {
  if (queued.readyKeys.length === 0 && queued.pendingKeys.length === 0) return;
  after(async () => {
    if (queued.readyKeys.length > 0) {
      await drainPendingStorageDeletes({ keys: queued.readyKeys });
    }
    if (queued.pendingKeys.length > 0) {
      await deleteObjects(queued.pendingKeys);
    }
  });
}

export type VerifiedUpload = {
  size: number;
  uploadKey: string;
  finalKey: string;
};

/**
 * Verifies an uploaded object exists in R2 and is within the size cap, then
 * copies it to a new key. The presigned PUT URL stays valid for minutes and only
 * reaches the upload key, so it can't change a file that others already see.
 * Deletes the DB row and queues the R2 key for cleanup if oversized.
 *
 * The copy is queued for deletion until `claimVerifiedUpload` commits. Call
 * `discardVerifiedUploads` when that will not happen.
 */
export async function verifyUploadedObject({
  id,
  storageKey,
}: {
  id: string;
  storageKey: string;
}): Promise<VerifiedUpload> {
  const head = await headObject(storageKey);
  if (!head) {
    throw new AccessError(400, "File was not uploaded");
  }
  if (head.contentLength <= 0 || head.contentLength > MAX_FILE_SIZE_BYTES) {
    const queued = await prisma.$transaction(async (tx) => {
      const { count } = await tx.attachment.deleteMany({ where: { id } });
      if (count === 0) return { readyKeys: [], pendingKeys: [] };
      return enqueueStorageDeletes(tx, [{ storageKey, status: "PENDING" }]);
    });
    if (queued.pendingKeys.length > 0) {
      await deleteObjects(queued.pendingKeys);
    }
    throw new AccessError(
      400,
      `File must be between 1 byte and ${MAX_FILE_SIZE_LABEL}`
    );
  }

  const finalKey = `${storageKey}/${randomUUID()}`;
  await prisma.pendingStorageDelete.create({
    data: {
      storageKey: finalKey,
      deleteAfter: new Date(Date.now() + ATTACHMENT_PENDING_DELETE_GRACE_MS),
    },
  });
  if (!(await copyObject(storageKey, finalKey))) {
    throw new AccessError(400, "File was not uploaded");
  }
  return { size: head.contentLength, uploadKey: storageKey, finalKey };
}

/**
 * Call in the transaction that sets a row to READY with `finalKey`: keeps the
 * copy, and queues the upload key until its PUT URL has expired. Pass the result
 * to `scheduleStorageDelete` after commit.
 */
export async function claimVerifiedUpload(
  tx: Tx,
  uploads: VerifiedUpload[]
): Promise<QueuedStorageDelete> {
  await tx.pendingStorageDelete.deleteMany({
    where: { storageKey: { in: uploads.map((upload) => upload.finalKey) } },
  });
  return enqueueStorageDeletes(
    tx,
    uploads.map((upload) => ({
      storageKey: upload.uploadKey,
      status: "PENDING",
    }))
  );
}

/**
 * Removes copies that no row uses, so that failed requests can't fill the
 * bucket. A copy that was claimed after all has no queue row and is kept.
 */
export async function discardVerifiedUploads(
  uploads: VerifiedUpload[]
): Promise<void> {
  if (uploads.length === 0) return;
  const keys = uploads.map((upload) => upload.finalKey);
  try {
    await prisma.pendingStorageDelete.updateMany({
      where: { storageKey: { in: keys } },
      data: { deleteAfter: new Date() },
    });
    await drainPendingStorageDeletes({ keys });
  } catch (error) {
    // The cron job retries. The caller's own error matters more.
    console.error("Failed to discard uploaded copies:", error);
  }
}
