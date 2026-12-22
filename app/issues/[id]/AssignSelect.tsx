"use client";
import { Select, Text } from "@radix-ui/themes";
import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import toast from "react-hot-toast";
import { Skeleton } from "@/app/_components";
import { apiErrorMessage } from "@/app/helper/apiErrorMessage";
import type { MemberDto } from "@/lib/groups";

type AssignSelectProps = {
  issueId: number;
  groupId: number;
  assignedToUserId: string | null;
  disabled: boolean;
};

const NOBODY = "unassigned"; // Radix Select has no empty value

const AssignSelect = ({
  issueId,
  groupId,
  assignedToUserId,
  disabled,
}: AssignSelectProps) => {
  const router = useRouter();
  const labelId = useId();
  const [assignee, setAssignee] = useState(assignedToUserId);
  const [isSaving, setIsSaving] = useState(false);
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

  const assign = async (value: string) => {
    const userId = value === NOBODY ? null : value;
    setIsSaving(true);
    try {
      await axios.patch(`/api/issue/${issueId}`, { assignedToUserId: userId });
      setAssignee(userId);
      toast.success("Assignee updated");
      router.refresh();
    } catch (error) {
      toast.error(apiErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  };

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
          value={assignee ?? NOBODY}
          onValueChange={assign}
          disabled={disabled || isSaving}
        >
          <Select.Trigger aria-labelledby={labelId} className="w-full" />
          <Select.Content>
            <Select.Item value={NOBODY}>Unassigned</Select.Item>
            {members.map((member) => (
              <Select.Item key={member.id} value={member.id}>
                {member.name ?? member.email}
              </Select.Item>
            ))}
          </Select.Content>
        </Select.Root>
      )}
    </div>
  );
};

export default AssignSelect;
