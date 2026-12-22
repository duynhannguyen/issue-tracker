import type { Metadata } from "next";
import { notFound } from "next/navigation";
import IssueFormLoader from "@/app/issues/_components/IssueFormLoader";
import { guardPage, requireIssue } from "@/lib/access";
import { canEditIssue } from "@/lib/permissions";

export const metadata: Metadata = { title: "Issue Tracker | Edit issue" };

const EditIssuePage = async ({
  params,
}: {
  params: Promise<{ id: string }>;
}) => {
  const { issue, actor } = await guardPage(requireIssue((await params).id));
  if (!canEditIssue(actor, issue)) notFound();

  return <IssueFormLoader groupId={issue.groupId} issue={issue} />;
};

export default EditIssuePage;
