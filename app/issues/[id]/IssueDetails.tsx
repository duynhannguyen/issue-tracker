import type { Issue } from "@prisma/client";
import { Heading, Text } from "@radix-ui/themes";
import {
  DueDateBadge,
  LabelBadge,
  Markdown,
  StatusBadge,
} from "@/app/_components";
import type { AttachmentDto } from "@/lib/attachmentsConstants";
import { toIsoDate } from "@/lib/dueDate";
import type { LabelDto } from "@/lib/issueLabelsConstants";
import IssueAttachments from "./_attachments/IssueAttachments";

type Props = {
  issue: Issue;
  authorName: string;
  attachments: AttachmentDto[];
  labels: LabelDto[];
  canUpload: boolean;
};

const IssueDetails = ({
  issue,
  authorName,
  attachments,
  labels,
  canUpload,
}: Props) => (
  <article className="panel space-y-3 p-5 [overflow-wrap:anywhere]">
    <Heading>{issue.title}</Heading>
    <div className="flex flex-wrap items-center gap-3">
      <StatusBadge status={issue.status} />
      <DueDateBadge dueDate={toIsoDate(issue.dueDate)} status={issue.status} />
      <Text color="gray" size="2">
        Created by {authorName}, {issue.createdAt.toDateString()}
      </Text>
    </div>
    {labels.length > 0 && (
      <div
        role="group"
        className="flex flex-wrap items-center gap-1.5"
        aria-label="Labels"
      >
        {labels.map((label) => (
          <LabelBadge key={label.id} label={label} size="1" />
        ))}
      </div>
    )}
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
