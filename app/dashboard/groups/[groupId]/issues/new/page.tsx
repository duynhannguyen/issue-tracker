import type { Metadata } from "next";
import { Panel } from "@/app/_components";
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
  return (
    <Panel title="New issue">
      <IssueFormLoader groupId={group.id} />
    </Panel>
  );
};

export default NewIssuePage;
