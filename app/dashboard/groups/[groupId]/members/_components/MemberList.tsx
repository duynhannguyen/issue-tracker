"use client";
import { Badge, Button, Flex, Text } from "@radix-ui/themes";
import axios from "axios";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { ConfirmDialog } from "@/app/_components";
import BadgeMiniIcons from "@/app/_components/BadgeMiniIcons";
import MemberBadgeAvatar from "@/app/_components/MemberBadgeAvatar";
import type { BadgeProfileSummary } from "@/lib/badges";
import type { MemberDto } from "@/lib/groups";

type Props = {
  groupId: number;
  members: MemberDto[];
  canManage: boolean;
  badgeSummaries: Record<string, BadgeProfileSummary>;
};

const MemberList = ({
  groupId,
  members,
  canManage,
  badgeSummaries,
}: Props) => {
  const router = useRouter();

  return (
    <ul className="divide-y divide-[--gray-6]">
      {members.map((member) => {
        const name = member.name ?? member.email ?? "Unknown";
        const summary = badgeSummaries[member.id];
        return (
          <Flex key={member.id} align="center" gap="3" px="4" py="3" asChild>
            <li>
              <MemberBadgeAvatar
                userId={member.id}
                name={name}
                image={member.image}
                size="2"
                initialSummary={summary}
                hoverCard
              />
              <div className="min-w-0 flex-1">
                <Flex align="center" gap="2">
                  <Text as="div" size="2" weight="medium" truncate>
                    {name}
                  </Text>
                  {summary && summary.topBadges.length > 0 && (
                    <BadgeMiniIcons badges={summary.topBadges} size={16} />
                  )}
                </Flex>
                <Text as="div" size="1" color="gray" truncate>
                  {member.email}
                  {summary &&
                    summary.unlockedCount > 0 &&
                    ` · ${summary.unlockedCount} badges`}
                </Text>
              </div>
              <Badge color={member.role === "OWNER" ? "amber" : "gray"}>
                {member.role === "OWNER" ? "Owner" : "Member"}
              </Badge>
              {canManage && member.role !== "OWNER" && (
                <ConfirmDialog
                  trigger={
                    <Button
                      variant="soft"
                      color="red"
                      aria-label={`Remove ${name}`}
                    >
                      Remove
                    </Button>
                  }
                  title={`Remove ${name}?`}
                  description={`Issues assigned to ${name} in this group will become unassigned.`}
                  confirmLabel="Remove"
                  onConfirm={async () => {
                    await axios.delete(
                      `/api/groups/${groupId}/members/${member.id}`
                    );
                    toast.success(`${name} was removed`);
                    router.refresh();
                  }}
                />
              )}
            </li>
          </Flex>
        );
      })}
    </ul>
  );
};

export default MemberList;
