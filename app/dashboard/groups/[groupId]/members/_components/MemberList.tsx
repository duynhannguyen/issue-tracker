"use client";
import { Avatar, Badge, Button, Flex, Text } from "@radix-ui/themes";
import axios from "axios";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { ConfirmDialog } from "@/app/_components";
import type { MemberDto } from "@/lib/groups";

type Props = { groupId: number; members: MemberDto[]; canManage: boolean };

const MemberList = ({ groupId, members, canManage }: Props) => {
  const router = useRouter();

  return (
    <ul className="divide-y rounded-lg border">
      {members.map((member) => {
        const name = member.name ?? member.email ?? "Unknown";
        return (
          <Flex key={member.id} align="center" gap="3" p="3" asChild>
            <li>
              <Avatar
                src={member.image ?? undefined}
                fallback={name[0].toUpperCase()}
                size="2"
                radius="full"
              />
              <div className="min-w-0 flex-1">
                <Text as="div" size="2" weight="medium" truncate>
                  {name}
                </Text>
                <Text as="div" size="1" color="gray" truncate>
                  {member.email}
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
