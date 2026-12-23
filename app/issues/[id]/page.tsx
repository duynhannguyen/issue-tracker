import { Box, Flex, Grid, Text } from "@radix-ui/themes";
import type { Metadata } from "next";
import { cache, type ReactNode } from "react";
import { CustomLink, PriorityLabel, StatusBadge } from "@/app/_components";
import MarkIssueRead from "@/app/_notifications/MarkIssueRead";
import LiveRefresh from "@/app/_realtime/LiveRefresh";
import LiveStatus from "@/app/_realtime/LiveStatus";
import { AccessError, guardPage, requireIssue } from "@/lib/access";
import { nameOf } from "@/lib/activity";
import { canAssignIssue, canDeleteIssue, canEditIssue } from "@/lib/permissions";
import prisma from "@/prisma/client";
import ActivitySection from "./_activity/ActivitySection";
import AssignSelect from "./AssignSelect";
import DeleteIssueButton from "./DeleteIssueButton";
import EditIssueButton from "./EditIssueButton";
import IssueDetails from "./IssueDetails";

type Props = { params: Promise<{ id: string }> };

// The page and its metadata need the same issue in one request.
const getIssue = cache(requireIssue);

const IssueDetailPage = async ({ params }: Props) => {
  const { issue, group, actor } = await guardPage(getIssue((await params).id));
  const author = await prisma.user.findUnique({
    where: { id: issue.authorId },
    select: { name: true, image: true },
  });
  const createdBy = {
    id: issue.authorId,
    name: nameOf(author ?? undefined),
    image: author?.image ?? null,
  };

  return (
    <Flex direction="column" gap="4">
      <MarkIssueRead issueId={issue.id} />
      <LiveRefresh groupId={group.id} issueId={issue.id} />
      <div>
        <CustomLink href={`/dashboard/groups/${group.id}/issues`}>
          {`← ${group.name}`}
        </CustomLink>
      </div>
      {/* In page order the timeline comes last, so phones show the buttons
          first. Radix `sm` is Tailwind `md`. */}
      <Grid columns={{ initial: "1", sm: "5" }} gap="4">
        <Box className="min-w-0 md:col-span-4">
          <IssueDetails issue={issue} authorName={author?.name ?? "Unknown"} />
        </Box>
        <section
          aria-label="Details"
          className="panel flex flex-col gap-4 self-start p-4 md:row-span-2"
        >
          <dl className="flex gap-8 md:flex-col md:gap-4">
            <Detail label="Status">
              <StatusBadge status={issue.status} />
            </Detail>
            <Detail label="Priority">
              <PriorityLabel priority={issue.priority} />
            </Detail>
          </dl>
          <AssignSelect
            issueId={issue.id}
            groupId={group.id}
            assignedToUserId={issue.assignedToUserId}
            disabled={!canAssignIssue(actor, issue)}
          />
          {canEditIssue(actor, issue) && <EditIssueButton issueId={issue.id} />}
          {canDeleteIssue(actor, issue) && (
            <DeleteIssueButton issueId={issue.id} groupId={group.id} />
          )}
        </section>
        <Box className="min-w-0 md:col-span-4">
          <ActivitySection
            issueId={issue.id}
            createdBy={createdBy}
            createdAt={issue.createdAt.toISOString()}
            status={<LiveStatus />}
          />
        </Box>
      </Grid>
    </Flex>
  );
};

const Detail = ({ label, children }: { label: string; children: ReactNode }) => (
  <div>
    <Text as="div" size="2" weight="bold" mb="1" asChild>
      <dt>{label}</dt>
    </Text>
    <dd>{children}</dd>
  </div>
);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  try {
    const { issue } = await getIssue((await params).id);
    return { title: issue.title, description: `Issue ${issue.id}` };
  } catch (error) {
    // Don't tell outsiders the title of an issue they can't open.
    if (error instanceof AccessError) return { title: "Page not found" };
    throw error;
  }
}

export default IssueDetailPage;
