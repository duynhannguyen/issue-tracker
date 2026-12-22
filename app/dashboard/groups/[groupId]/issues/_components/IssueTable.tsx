import type { Issue } from "@prisma/client";
import { ArrowDownIcon, ArrowUpIcon } from "@radix-ui/react-icons";
import { Table, Text } from "@radix-ui/themes";
import Link from "next/link";
import { CustomLink, IssueStatusBadge } from "@/app/_components";
import {
  type IssueListQuery,
  issueQueryString,
  type SortField,
} from "@/lib/issueQuery";

type Props = {
  query: IssueListQuery;
  issues: (Issue & { author: { name: string | null } })[];
};

const columns: { title: string; value: SortField; className?: string }[] = [
  { title: "Issue", value: "title" },
  { title: "Priority", value: "priority", className: "hidden md:table-cell" },
  { title: "Status", value: "status", className: "hidden md:table-cell" },
  { title: "Created", value: "createdAt", className: "hidden md:table-cell" },
];

const IssueTable = ({ issues, query }: Props) => (
  <Table.Root variant="surface">
    <Table.Header>
      <Table.Row>
        {columns.map(({ title, value, className }) => {
          const sorted = query.orderBy === value;
          const ascending = sorted && query.dir === "asc";
          return (
            <Table.ColumnHeaderCell
              key={value}
              className={className}
              aria-sort={
                sorted ? (ascending ? "ascending" : "descending") : undefined
              }
            >
              <Link
                href={
                  issueQueryString(query, {
                    orderBy: value,
                    dir: ascending ? "desc" : "asc",
                    page: 1,
                  }) || "?"
                }
              >
                {title}{" "}
                {sorted &&
                  (ascending ? (
                    <ArrowUpIcon className="inline" aria-hidden />
                  ) : (
                    <ArrowDownIcon className="inline" aria-hidden />
                  ))}
              </Link>
            </Table.ColumnHeaderCell>
          );
        })}
      </Table.Row>
    </Table.Header>

    <Table.Body>
      {issues.map((issue) => (
        <Table.Row key={issue.id}>
          <Table.Cell className="space-y-2">
            <CustomLink href={`/issues/${issue.id}`}>{issue.title}</CustomLink>
            <div>
              <Text color="gray" size="1">
                Created by {issue.author.name}
              </Text>
            </div>
            <div className="flex gap-2 md:hidden">
              <IssueStatusBadge status={issue.status} />
              <IssueStatusBadge priority={issue.priority} />
            </div>
          </Table.Cell>
          <Table.Cell className="hidden md:table-cell">
            <IssueStatusBadge priority={issue.priority} />
          </Table.Cell>
          <Table.Cell className="hidden md:table-cell">
            <IssueStatusBadge status={issue.status} />
          </Table.Cell>
          <Table.Cell className="hidden md:table-cell">
            {issue.createdAt.toDateString()}
          </Table.Cell>
        </Table.Row>
      ))}
    </Table.Body>
  </Table.Root>
);

export default IssueTable;
