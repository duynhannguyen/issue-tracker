import { Text } from "@radix-ui/themes";
import Link from "next/link";
import { StatusBar } from "@/app/_components";
import { type GroupSummary, totalOf } from "@/lib/overview";
import GroupIcon from "./GroupIcon";

const GroupCard = ({ group }: { group: GroupSummary }) => {
  const { memberCount, counts } = group;

  return (
    <Link
      href={`/dashboard/groups/${group.id}/issues`}
      className="panel block h-full space-y-3 p-4 transition-colors hover:border-[--gray-8]"
    >
      <div className="flex items-center gap-3">
        <GroupIcon group={group} />
        <div className="min-w-0">
          <Text as="div" weight="bold" truncate>
            {group.name}
          </Text>
          <Text as="div" size="2" color="gray">
            {memberCount} {memberCount === 1 ? "member" : "members"}
          </Text>
        </div>
      </div>
      <StatusBar counts={counts} />
      <Text as="div" size="2" color="gray">
        {totalOf(counts) === 0
          ? "No issues yet"
          : `${counts.OPEN} open, ${counts.IN_PROGRESS} in progress, ${counts.CLOSED} closed`}
      </Text>
    </Link>
  );
};

export default GroupCard;
