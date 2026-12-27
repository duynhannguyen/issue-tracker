import { Heading } from "@radix-ui/themes";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CustomLink } from "@/app/_components";
import IssueFormLoader from "@/app/issues/_components/IssueFormLoader";
import { guardPage, requireIssue } from "@/lib/access";
import { isDemoUser } from "@/lib/demo";
import { canEditIssue } from "@/lib/permissions";
import { isStorageEnabled } from "@/lib/storage";

export const metadata: Metadata = { title: "Issue Tracker | Edit issue" };

const EditIssuePage = async ({
  params,
}: {
  params: Promise<{ id: string }>;
}) => {
  const { issue, user, actor } = await guardPage(requireIssue((await params).id));
  if (!canEditIssue(actor, issue)) notFound();

  return (
    <div className="space-y-4">
      <CustomLink href={`/issues/${issue.id}`}>← Back to issue</CustomLink>
      <Heading size="6">Edit issue</Heading>
      <div className="panel">
        <IssueFormLoader
          groupId={issue.groupId}
          issue={issue}
          canAttach={isStorageEnabled() && !isDemoUser(user)}
        />
      </div>
    </div>
  );
};

export default EditIssuePage;
