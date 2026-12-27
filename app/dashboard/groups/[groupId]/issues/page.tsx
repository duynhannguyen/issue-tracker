import { Button, Flex, Text } from "@radix-ui/themes";
import type { Metadata } from "next";
import Link from "next/link";
import Pagination from "@/app/_components/Pagination";
import { guardPage, requireMembership } from "@/lib/access";
import { getBoard } from "@/lib/board";
import {
  clampPage,
  type IssueListQuery,
  issueQueryString,
  issueWhere,
  PAGE_SIZE,
  parseIssueQuery,
} from "@/lib/issueQuery";
import { countIssues, totalOf } from "@/lib/overview";
import { canAssignIssue, canEditIssue } from "@/lib/permissions";
import prisma from "@/prisma/client";
import Board from "./_components/Board";
import IssueTable, { type IssueTableRow } from "./_components/IssueTable";
import SearchBox from "./_components/SearchBox";
import StatusTiles from "./_components/StatusTiles";
import ViewSwitch from "./_components/ViewSwitch";

type Props = {
  params: Promise<{ groupId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export const metadata: Metadata = {
  title: "Issue Tracker | Issues",
  description: "Issues in this group",
};

const GroupIssuesPage = async ({ params, searchParams }: Props) => {
  const { group, actor } = await guardPage(
    requireMembership((await params).groupId)
  );
  const requested = parseIssueQuery(await searchParams);

  const listPath = `/dashboard/groups/${group.id}/issues`;
  const counts = await countIssues(group.id, requested.q);
  // With a search, `counts` only has the matches, so ask for the whole group.
  const groupTotal = requested.q
    ? totalOf(await countIssues(group.id))
    : totalOf(counts);
  if (groupTotal === 0) {
    return (
      <EmptyState
        text="No issues yet"
        action="Create the first issue"
        href={`/dashboard/groups/${group.id}/issues/new`}
      />
    );
  }

  if (requested.view === "board") {
    const columns = await getBoard(group.id, actor, requested.q);
    return (
      <Flex direction="column" gap="4">
        <Toolbar query={requested} listPath={listPath} />
        {totalOf(counts) === 0 ? (
          <EmptyState
            text="No issues match this search"
            action="Clear search"
            href={listPath + issueQueryString(requested, { q: undefined })}
          />
        ) : (
          <Board columns={columns} query={requested} groupId={group.id} />
        )}
      </Flex>
    );
  }

  const issueCount = requested.status
    ? counts[requested.status]
    : totalOf(counts);
  const query = { ...requested, page: clampPage(requested.page, issueCount) };
  const issues = await prisma.issue.findMany({
    where: issueWhere(group.id, { status: requested.status, q: requested.q }),
    include: {
      author: { select: { name: true } },
      assignedToUser: { select: { name: true, email: true, image: true } },
    },
    // The id keeps the order stable when the sorted values are equal.
    orderBy: [{ [query.orderBy]: query.dir }, { id: "desc" }],
    skip: (query.page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
  });

  const rows: IssueTableRow[] = issues.map((issue) => ({
    id: issue.id,
    title: issue.title,
    status: issue.status,
    priority: issue.priority,
    authorName: issue.author.name,
    assignedToUserId: issue.assignedToUserId,
    assignee: issue.assignedToUser,
    canEdit: canEditIssue(actor, {
      authorId: issue.authorId,
      assignedToUserId: issue.assignedToUserId,
    }),
    canAssign: canAssignIssue(actor, {
      authorId: issue.authorId,
      assignedToUserId: issue.assignedToUserId,
    }),
    createdAtLabel: issue.createdAt.toDateString(),
  }));

  return (
    <Flex direction="column" gap="4">
      <Toolbar query={query} listPath={listPath} />
      <StatusTiles query={query} counts={counts} />
      {issueCount === 0 ? (
        <EmptyState
          text={
            query.q ? "No issues match this search" : "No issues match this filter"
          }
          action={query.q ? "Clear search" : "Clear filter"}
          href={
            listPath +
            issueQueryString(query, {
              status: query.q ? query.status : undefined,
              q: undefined,
              page: 1,
            })
          }
        />
      ) : (
        <>
          <IssueTable query={query} groupId={group.id} issues={rows} />
          <Pagination query={query} itemCount={issueCount} />
        </>
      )}
    </Flex>
  );
};

const Toolbar = ({
  query,
  listPath,
}: {
  query: IssueListQuery;
  listPath: string;
}) => (
  <Flex justify="between" align="center" gap="3" wrap="wrap">
    <SearchBox query={query} action={listPath} />
    <ViewSwitch query={query} />
  </Flex>
);

const EmptyState = ({
  text,
  action,
  href,
}: {
  text: string;
  action: string;
  href: string;
}) => (
  <Flex direction="column" align="center" gap="3" py="8" className="panel">
    <Text color="gray">{text}</Text>
    <Button asChild variant="soft">
      <Link href={href}>{action}</Link>
    </Button>
  </Flex>
);

export default GroupIssuesPage;
