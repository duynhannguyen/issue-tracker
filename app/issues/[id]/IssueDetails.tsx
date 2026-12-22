import type { Issue } from "@prisma/client";
import { Card, Heading, Text } from "@radix-ui/themes";
import ReactMarkdown from "react-markdown";
import { IssueStatusBadge } from "@/app/_components";

type Props = { issue: Issue; authorName: string };

const IssueDetails = ({ issue, authorName }: Props) => (
  <>
    <Heading className="break-words">{issue.title}</Heading>
    <div className="my-2 flex flex-wrap items-center gap-3">
      <IssueStatusBadge status={issue.status} />
      <IssueStatusBadge priority={issue.priority} />
      <Text color="gray" size="2">
        Created by {authorName}, {issue.createdAt.toDateString()}
      </Text>
    </div>
    <Card className="prose max-w-full" mt="4">
      <ReactMarkdown>{issue.description}</ReactMarkdown>
    </Card>
  </>
);

export default IssueDetails;
