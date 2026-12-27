-- CreateEnum
CREATE TYPE "AttachmentStatus" AS ENUM ('PENDING', 'READY');

-- CreateEnum
CREATE TYPE "AttachmentScope" AS ENUM ('ISSUE', 'COMMENT');

-- CreateTable
CREATE TABLE "Attachment" (
    "id" TEXT NOT NULL,
    "issueId" INTEGER NOT NULL,
    "commentId" INTEGER,
    "uploaderId" TEXT NOT NULL,
    "scope" "AttachmentScope" NOT NULL,
    "storageKey" TEXT NOT NULL,
    "filename" VARCHAR(255) NOT NULL,
    "mimeType" VARCHAR(127) NOT NULL,
    "size" INTEGER NOT NULL,
    "status" "AttachmentStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Attachment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Attachment_storageKey_key" ON "Attachment"("storageKey");

-- CreateIndex
CREATE INDEX "Attachment_issueId_scope_status_idx" ON "Attachment"("issueId", "scope", "status");

-- CreateIndex
CREATE INDEX "Attachment_issueId_commentId_status_idx" ON "Attachment"("issueId", "commentId", "status");

-- CreateIndex
CREATE INDEX "Attachment_uploaderId_scope_status_createdAt_idx" ON "Attachment"("uploaderId", "scope", "status", "createdAt");

-- CreateIndex
CREATE INDEX "Attachment_status_createdAt_idx" ON "Attachment"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_issueId_fkey" FOREIGN KEY ("issueId") REFERENCES "Issue"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "Comment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_uploaderId_fkey" FOREIGN KEY ("uploaderId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "PendingStorageDelete" (
    "id" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "deleteAfter" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PendingStorageDelete_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PendingStorageDelete_storageKey_key" ON "PendingStorageDelete"("storageKey");

-- CreateIndex
CREATE INDEX "PendingStorageDelete_deleteAfter_idx" ON "PendingStorageDelete"("deleteAfter");
