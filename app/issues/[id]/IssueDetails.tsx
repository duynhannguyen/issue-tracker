import type { Issue } from "@prisma/client";
import { Heading, Text } from "@radix-ui/themes";
import { Markdown, StatusBadge } from "@/app/_components";
import type { AttachmentDto } from "@/lib/attachmentsConstants";
import IssueAttachments from "./_attachments/IssueAttachments";

type Props = {
  issue: Issue;
  authorName: string;
  attachments: AttachmentDto[];
  canUpload: boolean;
};

const IssueDetails = ({ issue, authorName, attachments, canUpload }: Props) => (
  <article className="panel space-y-3 p-5 [overflow-wrap:anywhere]">
    <Heading>{issue.title}</Heading>
    <div className="flex flex-wrap items-center gap-3">
      <StatusBadge status={issue.status} />
      <Text color="gray" size="2">
        Created by {authorName}, {issue.createdAt.toDateString()}
      </Text>
    </div>
    <div className="prose max-w-none dark:prose-invert">
      <Markdown>{issue.description}</Markdown>
    </div>
    <IssueAttachments
      issueId={issue.id}
      attachments={attachments}
      canUpload={canUpload}
    />
  </article>
);

export default IssueDetails;
