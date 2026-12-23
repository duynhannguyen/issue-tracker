import { Button, Flex, Heading } from "@radix-ui/themes";
import Link from "next/link";
import type { ReactNode } from "react";
import LiveRefresh from "@/app/_realtime/LiveRefresh";
import { guardPage, requireMembership } from "@/lib/access";
import GroupTabs from "./_components/GroupTabs";

type Props = { children: ReactNode; params: Promise<{ groupId: string }> };

// Pages below check access again: a layout does not protect its pages.
const GroupLayout = async ({ children, params }: Props) => {
  const { group } = await guardPage(requireMembership((await params).groupId));

  return (
    <Flex direction="column" gap="4">
      <LiveRefresh groupId={group.id} />
      <Flex justify="between" align="center" gap="3">
        <Flex align="center" gap="2" minWidth="0">
          <span
            aria-hidden
            className="h-4 w-4 shrink-0 rounded"
            style={{ backgroundColor: group.color }}
          />
          <Heading size="5" truncate>
            {group.name}
          </Heading>
        </Flex>
        <Button asChild>
          <Link href={`/dashboard/groups/${group.id}/issues/new`}>
            New issue
          </Link>
        </Button>
      </Flex>
      <GroupTabs groupId={group.id} />
      {children}
    </Flex>
  );
};

export default GroupLayout;
