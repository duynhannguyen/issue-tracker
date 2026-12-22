import type { Metadata } from "next";
import IssueFormLoader from "@/app/issues/_components/IssueFormLoader";
import { guardPage, requireMembership } from "@/lib/access";

export const metadata: Metadata = {
  title: "Issue Tracker | New issue",
  description: "Create a new issue",
};

const NewIssuePage = async ({
  params,
}: {
  params: Promise<{ groupId: string }>;
}) => {
  const { group } = await guardPage(requireMembership((await params).groupId));
  return <IssueFormLoader groupId={group.id} />;
};

export default NewIssuePage;
