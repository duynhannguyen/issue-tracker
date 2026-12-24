import { Text } from "@radix-ui/themes";
import Link from "next/link";
import { Panel, PriorityLabel, StatusBadge } from "@/app/_components";
import type { AssignedIssue } from "@/lib/overview";

type Props = { issues: AssignedIssue[]; count: number };

const AssignedList = ({ issues, count }: Props) => (
  <Panel
    title="Assigned to you"
    aside={
      count > issues.length && (
        <Text size="2" color="gray">
          Top {issues.length} of {count}
        </Text>
      )
    }
  >
    {issues.length === 0 ? (
      <Text as="p" size="2" color="gray" className="p-4">
        Nothing to do. Issues that people assign to you show up here.
      </Text>
    ) : (
      <ul className="divide-y divide-[--gray-6]">
        {issues.map((issue) => (
          <li key={issue.id}>
            <Link
              href={`/issues/${issue.id}`}
              className="block space-y-1.5 px-4 py-3 transition-colors hover:bg-[--gray-2]"
            >
              <Text as="div" size="2" weight="medium" truncate>
                {issue.title}
              </Text>
              <div className="flex items-center gap-3">
                <StatusBadge status={issue.status} />
                <PriorityLabel priority={issue.priority} />
                <Text size="2" color="gray" truncate>
                  {issue.groupName}
                </Text>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    )}
  </Panel>
);

export default AssignedList;
