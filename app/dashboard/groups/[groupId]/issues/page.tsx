import { Button, Flex, Text } from "@radix-ui/themes";
import type { Metadata } from "next";
import Link from "next/link";
import Pagination from "@/app/_components/Pagination";
import { guardPage, requireMembership } from "@/lib/access";
import { getBoard } from "@/lib/board";
import { todayIsoUtc, toIsoDate } from "@/lib/dueDate";
import { listMembers, type MemberDto } from "@/lib/groups";
import {
  DEFAULT_LABEL_COLOR,
  isLabelColor,
  type LabelDto,
} from "@/lib/issueLabelsConstants";
import {
  clampPage,
  hasActiveFilters,
  type IssueFilter,
  type IssueListQuery,
  issueOrderBy,
  issueQueryString,
  issueWhere,
  PAGE_SIZE,
  parseIssueQuery,
} from "@/lib/issueQuery";
import { countIssues, totalOf } from "@/lib/overview";
import { canAssignIssue, canDeleteIssue, canEditIssue } from "@/lib/permissions";
import prisma from "@/prisma/client";
import Board from "./_components/Board";
import FilterBar from "./_components/FilterBar";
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

const CLEAR_FILTERS: Partial<IssueListQuery> = {
  q: undefined,
  priority: undefined,
  assignee: undefined,
  label: undefined,
  due: undefined,
  page: 1,
};

const GroupIssuesPage = async ({ params, searchParams }: Props) => {
  const { group, actor } = await guardPage(
    requireMembership((await params).groupId)
  );
  const requested = parseIssueQuery(await searchParams);

  const listPath = `/dashboard/groups/${group.id}/issues`;
  const now = new Date();
  const todayIso = todayIsoUtc(now);
  const filter: Omit<IssueFilter, "status"> = {
    q: requested.q,
    priority: requested.priority,
    assignee: requested.assignee,
    label: requested.label,
    due: requested.due,
  };
  const ctx = { currentUserId: actor.userId, now };
  const filtersActive = hasActiveFilters(requested);

  const [counts, labelsRaw, members, unfilteredCounts] = await Promise.all([
    countIssues(group.id, filter, ctx),
    prisma.label.findMany({
      where: { groupId: group.id },
      select: { id: true, name: true, color: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    }),
    listMembers(group.id),
    filtersActive
      ? countIssues(group.id, undefined, ctx)
      : Promise.resolve(null),
  ]);

  const labels: LabelDto[] = labelsRaw.map((label) => ({
    id: label.id,
    name: label.name,
    color: isLabelColor(label.color) ? label.color : DEFAULT_LABEL_COLOR,
  }));

  // With active filters, `counts` only has the matches, so check the whole group.
  const groupTotal = unfilteredCounts
    ? totalOf(unfilteredCounts)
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
    const columns = await getBoard(group.id, actor, filter, now);
    return (
      <Flex direction="column" gap="4">
        <Toolbar
          query={requested}
          groupId={group.id}
          listPath={listPath}
          labels={labels}
          members={members}
        />
        {totalOf(counts) === 0 ? (
          <EmptyState
            text="No issues match these filters"
            action="Clear filters"
            href={listPath + issueQueryString(requested, CLEAR_FILTERS)}
          />
        ) : (
          <Board
            columns={columns}
            query={requested}
            groupId={group.id}
            members={members}
            todayIso={todayIso}
          />
        )}
      </Flex>
    );
  }

  const issueCount = requested.status
    ? counts[requested.status]
    : totalOf(counts);
  const query = { ...requested, page: clampPage(requested.page, issueCount) };
  const issues = await prisma.issue.findMany({
    where: issueWhere(group.id, { status: requested.status, ...filter }, ctx),
    include: {
      author: { select: { name: true } },
      assignedToUser: { select: { name: true, email: true, image: true } },
      labels: {
        include: { label: { select: { id: true, name: true, color: true } } },
        orderBy: [{ label: { name: "asc" } }, { labelId: "asc" }],
      },
    },
    orderBy: issueOrderBy(query.orderBy, query.dir),
    skip: (query.page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
  });

  const rows: IssueTableRow[] = issues.map((issue) => {
    const ownership = {
      authorId: issue.authorId,
      assignedToUserId: issue.assignedToUserId,
    };
    return {
      id: issue.id,
      title: issue.title,
      status: issue.status,
      priority: issue.priority,
      authorName: issue.author.name,
      assignedToUserId: issue.assignedToUserId,
      assignee: issue.assignedToUser,
      dueDate: toIsoDate(issue.dueDate),
      labels: issue.labels.map(({ label }) => ({
        id: label.id,
        name: label.name,
        color: isLabelColor(label.color) ? label.color : DEFAULT_LABEL_COLOR,
      })),
      canEdit: canEditIssue(actor, ownership),
      canAssign: canAssignIssue(actor, ownership),
      canDelete: canDeleteIssue(actor, ownership),
      createdAtLabel: issue.createdAt.toDateString(),
    };
  });

  return (
    <Flex direction="column" gap="4">
      <Toolbar
        query={query}
        groupId={group.id}
        listPath={listPath}
        labels={labels}
        members={members}
      />
      <StatusTiles query={query} counts={counts} />
      {issueCount === 0 ? (
        <EmptyState
          text={
            filtersActive
              ? "No issues match these filters"
              : "No issues match this filter"
          }
          action={filtersActive ? "Clear filters" : "Clear filter"}
          href={
            listPath +
            issueQueryString(query, {
              ...CLEAR_FILTERS,
              status: filtersActive ? query.status : undefined,
            })
          }
        />
      ) : (
        <>
          <IssueTable
            query={query}
            groupId={group.id}
            issues={rows}
            labels={labels}
            members={members}
            todayIso={todayIso}
          />
          <Pagination query={query} itemCount={issueCount} />
        </>
      )}
    </Flex>
  );
};

const Toolbar = ({
  query,
  groupId,
  listPath,
  labels,
  members,
}: {
  query: IssueListQuery;
  groupId: number;
  listPath: string;
  labels: LabelDto[];
  members: MemberDto[];
}) => (
  <Flex direction="column" gap="3">
    <Flex justify="between" align="center" gap="3" wrap="wrap">
      <SearchBox query={query} action={listPath} />
      <ViewSwitch query={query} />
    </Flex>
    <FilterBar
      query={query}
      groupId={groupId}
      listPath={listPath}
      labels={labels}
      members={members}
    />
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
