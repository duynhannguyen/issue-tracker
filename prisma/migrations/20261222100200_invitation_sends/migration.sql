-- CreateTable
CREATE TABLE "InvitationSend" (
    "id" SERIAL NOT NULL,
    "inviterId" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvitationSend_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "InvitationSend_inviterId_sentAt_idx" ON "InvitationSend"("inviterId", "sentAt");

-- AddForeignKey
ALTER TABLE "InvitationSend" ADD CONSTRAINT "InvitationSend_inviterId_fkey" FOREIGN KEY ("inviterId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

