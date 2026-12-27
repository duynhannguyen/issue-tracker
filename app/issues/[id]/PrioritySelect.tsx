"use client";
import type { Priority } from "@prisma/client";
import { Select, Text } from "@radix-ui/themes";
import { useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { useRouter } from "next/navigation";
import { useId, useOptimistic, useTransition } from "react";
import toast from "react-hot-toast";
import { PriorityLabel } from "@/app/_components";
import { apiErrorMessage } from "@/app/helper/apiErrorMessage";
import { reread } from "@/app/helper/reread";
import { PRIORITIES } from "@/lib/labels";

type PrioritySelectProps = {
  issueId: number;
  priority: Priority;
  disabled: boolean;
};

const PrioritySelect = ({
  issueId,
  priority,
  disabled,
}: PrioritySelectProps) => {
  const router = useRouter();
  const queryClient = useQueryClient();
  const labelId = useId();
  const [isSaving, startSaving] = useTransition();
  // The chosen priority while saving, then whatever the server says again.
  const [current, setCurrent] = useOptimistic(priority);

  const changePriority = (value: string) => {
    const next = value as Priority;
    if (next === priority) return;
    startSaving(async () => {
      setCurrent(next);
      try {
        await axios.patch(`/api/issue/${issueId}`, { priority: next });
        toast.success("Priority updated");
        router.refresh();
        reread(queryClient, ["activity", issueId]);
      } catch (error) {
        toast.error(apiErrorMessage(error));
      }
    });
  };

  return (
    <div>
      <Text as="div" id={labelId} size="2" weight="bold" mb="1">
        Priority
      </Text>
      <Select.Root
        value={current}
        onValueChange={changePriority}
        disabled={disabled || isSaving}
      >
        <Select.Trigger aria-labelledby={labelId} className="w-full">
          <PriorityLabel priority={current} />
        </Select.Trigger>
        <Select.Content>
          {PRIORITIES.map((item) => (
            <Select.Item key={item} value={item}>
              <PriorityLabel priority={item} />
            </Select.Item>
          ))}
        </Select.Content>
      </Select.Root>
    </div>
  );
};

export default PrioritySelect;
