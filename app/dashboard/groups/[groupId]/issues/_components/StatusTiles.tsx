import type { Status } from "@prisma/client";
import { Text } from "@radix-ui/themes";
import classNames from "classnames";
import Link from "next/link";
import { StatusIcon } from "@/app/_components";
import { type IssueListQuery, issueQueryString } from "@/lib/issueQuery";
import { STATUS_COLORS, STATUS_LABELS, STATUSES } from "@/lib/labels";
import { type StatusCounts, totalOf } from "@/lib/overview";

type Props = { query: IssueListQuery; counts: StatusCounts };

/** How many issues have each status. Every number is a link that filters by it. */
const StatusTiles = ({ query, counts }: Props) => {
  const tile = (status?: Status) => {
    const isActive = query.status === status;
    return (
      <Link
        href={issueQueryString(query, { status, page: 1 }) || "?"}
        aria-current={isActive ? "true" : undefined}
        className={classNames(
          "panel block px-4 py-3 transition-colors",
          isActive
            ? "border-[--blue-9] ring-1 ring-[--blue-9]"
            : "hover:border-[--gray-8]"
        )}
      >
        <Text
          size="2"
          weight="medium"
          color={status && STATUS_COLORS[status]}
          className="flex items-center gap-1.5"
        >
          {status && <StatusIcon status={status} />}
          {status ? STATUS_LABELS[status] : "All"}
        </Text>
        <Text as="div" size="6" weight="bold">
          {status ? counts[status] : totalOf(counts)}
        </Text>
      </Link>
    );
  };

  return (
    <nav aria-label="Filter by status">
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <li>{tile()}</li>
        {STATUSES.map((status) => (
          <li key={status}>{tile(status)}</li>
        ))}
      </ul>
    </nav>
  );
};

export default StatusTiles;
