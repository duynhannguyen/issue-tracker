-- DropForeignKey
ALTER TABLE "IssueNoti" DROP CONSTRAINT "IssueNoti_userId_fkey";

-- DropForeignKey
ALTER TABLE "IssueNoti" DROP CONSTRAINT "IssueNoti_issueId_fkey";

-- DropTable
DROP TABLE "IssueNoti";

-- DropEnum
DROP TYPE "IssueAction";

-- DropEnum
DROP TYPE "EventKind";
