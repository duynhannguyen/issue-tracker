import type { Issue, User } from "@prisma/client";
import { ArrowDownIcon, ArrowUpIcon } from "@radix-ui/react-icons";
import { Table, Text } from "@radix-ui/themes";
import classNames from "classnames";
import Link from "next/link";
import { PriorityLabel, StatusBadge, UserAvatar } from "@/app/_components";
import {
  type IssueListQuery,
  issueQueryString,
  type SortField,
} from "@/lib/issueQuery";

type Props = {
  query: IssueListQuery;
  issues: (Issue & {
    author: Pick<User, "name">;
    assignedToUser: Pick<User, "name" | "email" | "image"> | null;
  })[];
};

// On phones the first column shows the status and the priority too.
const WIDE_ONLY = "hidden md:table-cell";

const columns: { title: string; sort?: SortField; className?: string }[] = [
  { title: "Issue", sort: "title" },
  { title: "Status", sort: "status", className: WIDE_ONLY },
  { title: "Priority", sort: "priority", className: WIDE_ONLY },
  { title: "Assignee", className: WIDE_ONLY },
  { title: "Created", sort: "createdAt", className: WIDE_ONLY },
];

const IssueTable = ({ issues, query }: Props) => (
  <div className="panel overflow-hidden">
    <Table.Root>
      <Table.Header className="bg-[--gray-2]">
        <Table.Row>
          {columns.map(({ title, sort, className }) => {
            const sorted = query.orderBy === sort;
            const ascending = sorted && query.dir === "asc";
            return (
              <Table.ColumnHeaderCell
                key={title}
                className={className}
                aria-sort={
                  sorted ? (ascending ? "ascending" : "descending") : undefined
                }
              >
                {sort ? (
                  <Link
                    href={
                      issueQueryString(query, {
                        orderBy: sort,
                        dir: ascending ? "desc" : "asc",
                        page: 1,
                      }) || "?"
                    }
                    className="hover:underline"
                  >
                    {title}{" "}
                    {sorted &&
                      (ascending ? (
                        <ArrowUpIcon className="inline" aria-hidden />
                      ) : (
                        <ArrowDownIcon className="inline" aria-hidden />
                      ))}
                  </Link>
                ) : (
                  title
                )}
              </Table.ColumnHeaderCell>
            );
          })}
        </Table.Row>
      </Table.Header>

      <Table.Body>
        {issues.map((issue) => (
          <Table.Row
            key={issue.id}
            align="center"
            className="hover:bg-[--gray-2]"
          >
            <Table.Cell className="space-y-1 [overflow-wrap:anywhere]">
              <Link
                href={`/issues/${issue.id}`}
                className="font-medium hover:underline"
              >
                {issue.title}
              </Link>
              <Text as="div" color="gray" size="1">
                Created by {issue.author.name}
              </Text>
              <div className="flex items-center gap-3 pt-1 md:hidden">
                <StatusBadge status={issue.status} />
                <PriorityLabel priority={issue.priority} />
              </div>
            </Table.Cell>
            <Table.Cell className={WIDE_ONLY}>
              <StatusBadge status={issue.status} />
            </Table.Cell>
            <Table.Cell className={WIDE_ONLY}>
              <PriorityLabel priority={issue.priority} />
            </Table.Cell>
            <Table.Cell className={WIDE_ONLY}>
              <Assignee user={issue.assignedToUser} />
            </Table.Cell>
            <Table.Cell className={classNames(WIDE_ONLY, "whitespace-nowrap")}>
              {issue.createdAt.toDateString()}
            </Table.Cell>
          </Table.Row>
        ))}
      </Table.Body>
    </Table.Root>
  </div>
);

const Assignee = ({
  user,
}: {
  user: Props["issues"][number]["assignedToUser"];
}) => {
  if (!user) return <Text color="gray">Unassigned</Text>;
  const name = user.name ?? user.email;
  return (
    <span className="flex items-center gap-2">
      <UserAvatar name={name} image={user.image} />
      <span className="max-w-[8rem] truncate">{name}</span>
    </span>
  );
};

export default IssueTable;
