"use client";
import type { Status } from "@prisma/client";
import { Select, Text } from "@radix-ui/themes";
import { useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { useRouter } from "next/navigation";
import { useId, useOptimistic, useTransition } from "react";
import toast from "react-hot-toast";
import { StatusIcon } from "@/app/_components";
import { apiErrorMessage } from "@/app/helper/apiErrorMessage";
import { reread } from "@/app/helper/reread";
import { STATUS_LABELS, STATUSES } from "@/lib/labels";

type StatusSelectProps = {
  issueId: number;
  status: Status;
  disabled: boolean;
};

const StatusSelect = ({ issueId, status, disabled }: StatusSelectProps) => {
  const router = useRouter();
  const queryClient = useQueryClient();
  const labelId = useId();
  const [isSaving, startSaving] = useTransition();
  // The chosen status while saving, then whatever the server says again.
  const [current, setCurrent] = useOptimistic(status);

  const changeStatus = (value: string) => {
    const next = value as Status;
    if (next === status) return;
    startSaving(async () => {
      setCurrent(next);
      try {
        await axios.patch(`/api/issue/${issueId}`, { status: next });
        toast.success("Status updated");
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
        Status
      </Text>
      <Select.Root
        value={current}
        onValueChange={changeStatus}
        disabled={disabled || isSaving}
      >
        <Select.Trigger aria-labelledby={labelId} className="w-full">
          <span className="flex items-center gap-2">
            <StatusIcon status={current} />
            {STATUS_LABELS[current]}
          </span>
        </Select.Trigger>
        <Select.Content>
          {STATUSES.map((item) => (
            <Select.Item key={item} value={item}>
              <span className="flex items-center gap-2">
                <StatusIcon status={item} />
                {STATUS_LABELS[item]}
              </span>
            </Select.Item>
          ))}
        </Select.Content>
      </Select.Root>
    </div>
  );
};

export default StatusSelect;
