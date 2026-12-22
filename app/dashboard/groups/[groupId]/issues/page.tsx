import { Button, Flex, Text } from "@radix-ui/themes";
import type { Metadata } from "next";
import Link from "next/link";
import Pagination from "@/app/_components/Pagination";
import { guardPage, requireMembership } from "@/lib/access";
import {
  clampPage,
  issueQueryString,
  PAGE_SIZE,
  parseIssueQuery,
} from "@/lib/issueQuery";
import prisma from "@/prisma/client";
import IssueStatusFilter from "./_components/IssueStatusFilter";
import IssueTable from "./_components/IssueTable";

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
  const where = { groupId: group.id, status: requested.status };

  const issueCount = await prisma.issue.count({ where });
  const query = { ...requested, page: clampPage(requested.page, issueCount) };
  const issues = await prisma.issue.findMany({
    where,
    include: { author: { select: { name: true } } },
    // The id keeps the order stable when the sorted values are equal.
    orderBy: [{ [query.orderBy]: query.dir }, { id: "desc" }],
    skip: (query.page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
  });

  if (issueCount === 0 && !query.status) {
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
    <Flex direction="column" gap="3">
      <div>
        <IssueStatusFilter query={query} />
      </div>
      {issueCount === 0 ? (
        <EmptyState
          text="No issues match this filter"
          action="Clear filter"
          href={
            listPath + issueQueryString(query, { status: undefined, page: 1 })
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
  <Flex direction="column" align="center" gap="3" py="8">
    <Text color="gray">{text}</Text>
    <Button asChild variant="soft">
      <Link href={href}>{action}</Link>
    </Button>
  </Flex>
);

export default GroupIssuesPage;
