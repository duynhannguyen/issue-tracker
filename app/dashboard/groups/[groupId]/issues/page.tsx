import { Button, Flex, Text } from "@radix-ui/themes";
import type { Metadata } from "next";
import Link from "next/link";
import Pagination from "@/app/_components/Pagination";
import { guardPage, requireMembership } from "@/lib/access";
import {
  clampPage,
  issueQueryString,
  issueWhere,
  PAGE_SIZE,
  parseIssueQuery,
} from "@/lib/issueQuery";
import { countIssues, totalOf } from "@/lib/overview";
import prisma from "@/prisma/client";
import IssueTable from "./_components/IssueTable";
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
  const { group } = await guardPage(requireMembership((await params).groupId));
  const requested = parseIssueQuery(await searchParams);

  const counts = await countIssues(group.id, requested.q);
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

  // With a search, `counts` only has the matches, so ask for the whole group.
  const groupTotal = query.q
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

  const listPath = `/dashboard/groups/${group.id}/issues`;
  return (
    <Flex direction="column" gap="4">
      <Flex justify="between" align="center" gap="3" wrap="wrap">
        <SearchBox query={query} action={listPath} />
        <ViewSwitch query={query} />
      </Flex>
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
          <IssueTable query={query} issues={issues} />
          <Pagination query={query} itemCount={issueCount} />
        </>
      )}
    </Flex>
  );
};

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
