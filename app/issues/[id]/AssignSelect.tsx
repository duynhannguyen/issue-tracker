"use client";
import { Select, Text } from "@radix-ui/themes";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { useRouter } from "next/navigation";
import { useId, useOptimistic, useTransition } from "react";
import toast from "react-hot-toast";
import { Skeleton } from "@/app/_components";
import MemberBadgeAvatar from "@/app/_components/MemberBadgeAvatar";
import { apiErrorMessage } from "@/app/helper/apiErrorMessage";
import { reread } from "@/app/helper/reread";
import type { MemberDto } from "@/lib/groups";
import { UNASSIGNED_VALUE } from "@/lib/labels";

type AssignSelectProps = {
  issueId: number;
  groupId: number;
  assignedToUserId: string | null;
  disabled: boolean;
};

const AssignSelect = ({
  issueId,
  groupId,
  assignedToUserId,
  disabled,
}: AssignSelectProps) => {
  const router = useRouter();
  const queryClient = useQueryClient();
  const labelId = useId();
  const [isSaving, startSaving] = useTransition();
  // The chosen person while saving, then whatever the server says again.
  const [assignee, setAssignee] = useOptimistic(assignedToUserId);
  const {
    data: members,
    error,
    isLoading,
  } = useQuery<MemberDto[]>({
    queryKey: ["members", groupId],
    queryFn: () =>
      axios
        .get(`/api/groups/${groupId}/members`)
        .then((res) => res.data.members),
  });

  const assign = (value: string) =>
    startSaving(async () => {
      const userId = value === UNASSIGNED_VALUE ? null : value;
      setAssignee(userId);
      try {
        await axios.patch(`/api/issue/${issueId}`, {
          assignedToUserId: userId,
        });
        toast.success("Assignee updated");
        router.refresh();
        reread(queryClient, ["activity", issueId]);
      } catch (error) {
        toast.error(apiErrorMessage(error));
      }
    });

  return (
    <div>
      <Text as="div" id={labelId} size="2" weight="bold" mb="1">
        Assignee
      </Text>
      {isLoading && <Skeleton height="2rem" />}
      {error && (
        <Text size="2" color="red">
          Couldn&apos;t load members
        </Text>
      )}
      {members && (
        <Select.Root
          value={assignee ?? UNASSIGNED_VALUE}
          onValueChange={assign}
          disabled={disabled || isSaving}
        >
          <Select.Trigger aria-labelledby={labelId} className="w-full" />
          <Select.Content>
            <Select.Item value={UNASSIGNED_VALUE}>Unassigned</Select.Item>
            {members.map((member) => {
              const label = member.name ?? member.email ?? "Someone";
              return (
                <Select.Item key={member.id} value={member.id}>
                  <span className="flex items-center gap-2">
                    <MemberBadgeAvatar
                      userId={member.id}
                      name={label}
                      image={member.image}
                    />
                    <span>{label}</span>
                  </span>
                </Select.Item>
              );
            })}
          </Select.Content>
        </Select.Root>
      )}
    </div>
  );
};

export default AssignSelect;
