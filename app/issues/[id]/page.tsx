import { Flex } from "@radix-ui/themes";
import type { Metadata } from "next";
import { cache } from "react";
import { CustomLink } from "@/app/_components";
import MarkIssueRead from "@/app/_notifications/MarkIssueRead";
import LiveRefresh from "@/app/_realtime/LiveRefresh";
import LiveStatus from "@/app/_realtime/LiveStatus";
import { IssueLabelsSelect } from "@/app/issues/_components/LabelPicker";
import { AccessError, guardPage, requireIssue } from "@/lib/access";
import { nameOf } from "@/lib/activity";
import { isDemoUser } from "@/lib/demo";
import { toIsoDate } from "@/lib/dueDate";
import {
  DEFAULT_LABEL_COLOR,
  isLabelColor,
  type LabelDto,
} from "@/lib/issueLabelsConstants";
import {
  canAssignIssue,
  canDeleteAttachment,
  canDeleteIssue,
  canEditIssue,
  canManageLabels,
} from "@/lib/permissions";
import { isStorageEnabled } from "@/lib/storage";
import prisma from "@/prisma/client";
import ActivitySection from "./_activity/ActivitySection";
import AssignSelect from "./AssignSelect";
import DeleteIssueButton from "./DeleteIssueButton";
import DueDateSelect from "./DueDateSelect";
import EditIssueButton from "./EditIssueButton";
import IssueDetails from "./IssueDetails";
import PrioritySelect from "./PrioritySelect";
import StatusSelect from "./StatusSelect";

type Props = { params: Promise<{ id: string }> };

// The page and its metadata need the same issue in one request.
const getIssue = cache(requireIssue);

const IssueDetailPage = async ({ params }: Props) => {
  const { issue, group, user, actor } = await guardPage(
    getIssue((await params).id)
  );
  const [author, rawAttachments, rawIssueLabels] = await Promise.all([
    prisma.user.findUnique({
      where: { id: issue.authorId },
      select: { name: true, image: true },
    }),
    prisma.attachment.findMany({
      where: {
        issueId: issue.id,
        scope: "ISSUE",
        commentId: null,
        status: "READY",
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        filename: true,
        mimeType: true,
        size: true,
        uploaderId: true,
        scope: true,
      },
    }),
    prisma.issueLabel.findMany({
      where: { issueId: issue.id },
      orderBy: [{ label: { name: "asc" } }, { labelId: "asc" }],
      select: {
        label: { select: { id: true, name: true, color: true } },
      },
    }),
  ]);
  const issueLabels: LabelDto[] = rawIssueLabels.map(({ label }) => ({
    id: label.id,
    name: label.name,
    color: isLabelColor(label.color) ? label.color : DEFAULT_LABEL_COLOR,
  }));
  const createdBy = {
    id: issue.authorId,
    name: nameOf(author ?? undefined),
    image: author?.image ?? null,
  };
  const canAttach = isStorageEnabled() && !isDemoUser(user);
  const issueAttachments = rawAttachments.map(
    ({ id, filename, mimeType, size, uploaderId, scope }) => ({
      id,
      filename,
      mimeType,
      size,
      canDelete: canDeleteAttachment(actor, { uploaderId, scope }, issue),
    })
  );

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
          first. */}
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_13rem]">
        <IssueDetails
          issue={issue}
          authorName={author?.name ?? "Unknown"}
          attachments={issueAttachments}
          labels={issueLabels}
          canUpload={canAttach && canEditIssue(actor, issue)}
        />
        <section
          aria-label="Details"
          className="panel flex flex-col gap-4 self-start p-4 md:row-span-2"
        >
          <StatusSelect
            issueId={issue.id}
            status={issue.status}
            disabled={!canEditIssue(actor, issue)}
          />
          <PrioritySelect
            issueId={issue.id}
            priority={issue.priority}
            disabled={!canEditIssue(actor, issue)}
          />
          <AssignSelect
            issueId={issue.id}
            groupId={group.id}
            assignedToUserId={issue.assignedToUserId}
            disabled={!canAssignIssue(actor, issue)}
          />
          <DueDateSelect
            issueId={issue.id}
            dueDate={toIsoDate(issue.dueDate)}
            disabled={!canEditIssue(actor, issue)}
          />
          <IssueLabelsSelect
            issueId={issue.id}
            groupId={group.id}
            initialLabels={issueLabels}
            disabled={!canEditIssue(actor, issue)}
            canManage={canManageLabels(actor)}
          />
          {canEditIssue(actor, issue) && <EditIssueButton issueId={issue.id} />}
          {canDeleteIssue(actor, issue) && (
            <DeleteIssueButton issueId={issue.id} groupId={group.id} />
          )}
        </section>
        <ActivitySection
          issueId={issue.id}
          groupId={group.id}
          canAttach={canAttach}
          createdBy={createdBy}
          createdAt={issue.createdAt.toISOString()}
          status={<LiveStatus />}
        />
      </div>
    </Flex>
  );
};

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
