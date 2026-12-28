"use client";

import type { Priority, Status } from "@prisma/client";
import { ChevronDownIcon } from "@radix-ui/react-icons";
import { Button, DropdownMenu, Flex, Popover, Text } from "@radix-ui/themes";
import axios from "axios";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";
import toast from "react-hot-toast";
import {
  ConfirmDialog,
  PriorityLabel,
  StatusIcon,
} from "@/app/_components";
import MemberBadgeAvatar from "@/app/_components/MemberBadgeAvatar";
import { apiErrorMessage } from "@/app/helper/apiErrorMessage";
import { MIN_DUE_DATE_YEAR, parseIsoDate } from "@/lib/dueDate";
import type { MemberDto } from "@/lib/groups";
import type { LabelDto } from "@/lib/issueLabelsConstants";
import { PRIORITIES, STATUS_LABELS, STATUSES } from "@/lib/labels";

type BulkActionPayload =
  | { type: "status"; status: Status }
  | { type: "priority"; priority: Priority }
  | { type: "assign"; assignedToUserId: string | null }
  | { type: "dueDate"; dueDate: string | null }
  | { type: "addLabel"; labelId: number }
  | { type: "removeLabel"; labelId: number };

type BulkActionBarProps = {
  groupId: number;
  selectedIds: number[];
  canAssignAll: boolean;
  canDeleteAll: boolean;
  members: MemberDto[];
  labels: LabelDto[];
  onDone: () => void;
  onClear: () => void;
};

function pluralIssues(count: number): string {
  return count === 1 ? "1 issue" : `${count} issues`;
}

/** Actions applied to the issues currently checked in the list table. */
const BulkActionBar = ({
  groupId,
  selectedIds,
  canAssignAll,
  canDeleteAll,
  members,
  labels,
  onDone,
  onClear,
}: BulkActionBarProps) => {
  const router = useRouter();
  const dueInputId = useId();
  const busyRef = useRef(false);
  const [isPending, startTransition] = useTransition();
  const [isWorking, setIsWorking] = useState(false);
  const [dueOpen, setDueOpen] = useState(false);
  const [dueInput, setDueInput] = useState("");

  const isBusy = isWorking || isPending;
  const parsedDue = dueInput ? parseIsoDate(dueInput) : null;
  const isValidDue =
    parsedDue !== null && parsedDue.getUTCFullYear() >= MIN_DUE_DATE_YEAR;

  const runAction = (
    action: BulkActionPayload,
    successMessage: (count: number) => string
  ) => {
    if (busyRef.current || selectedIds.length === 0) return;
    busyRef.current = true;
    setIsWorking(true);
    startTransition(async () => {
      try {
        const res = await axios.post<{ count: number }>(
          `/api/groups/${groupId}/issues/bulk`,
          { issueIds: selectedIds, action }
        );
        toast.success(successMessage(res.data.count));
        router.refresh();
        onDone();
      } catch (error) {
        toast.error(apiErrorMessage(error));
      } finally {
        busyRef.current = false;
        setIsWorking(false);
      }
    });
  };

  const applyDueDate = () => {
    if (!isValidDue) return;
    const value = dueInput;
    setDueOpen(false);
    setDueInput("");
    runAction({ type: "dueDate", dueDate: value }, (count) =>
      count === 0
        ? "No issues needed updating"
        : `Updated due date on ${pluralIssues(count)}`
    );
  };

  const clearDueDate = () => {
    setDueOpen(false);
    setDueInput("");
    runAction({ type: "dueDate", dueDate: null }, (count) =>
      count === 0
        ? "No issues needed updating"
        : `Cleared due date on ${pluralIssues(count)}`
    );
  };

  const deleteSelected = async () => {
    if (busyRef.current || selectedIds.length === 0) return;
    busyRef.current = true;
    setIsWorking(true);
    try {
      const res = await axios.post<{ count: number }>(
        `/api/groups/${groupId}/issues/bulk`,
        { issueIds: selectedIds, action: { type: "delete" } }
      );
      toast.success(`Deleted ${pluralIssues(res.data.count)}`);
      router.refresh();
      onDone();
    } finally {
      busyRef.current = false;
      setIsWorking(false);
    }
  };

  return (
    <div
      role="region"
      aria-label="Bulk actions"
      className="panel flex flex-wrap items-center gap-2 border-[--accent-7] bg-[--accent-2] px-3 py-2"
    >
      <Text size="2" weight="medium" className="mr-1 whitespace-nowrap">
        {selectedIds.length} selected
      </Text>

      <DropdownMenu.Root>
        <DropdownMenu.Trigger>
          <Button type="button" size="1" variant="soft" disabled={isBusy}>
            Status
            <ChevronDownIcon aria-hidden="true" />
          </Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          {STATUSES.map((status) => (
            <DropdownMenu.Item
              key={status}
              onSelect={() =>
                runAction({ type: "status", status }, (count) =>
                  count === 0
                    ? "No issues needed updating"
                    : `Updated status on ${pluralIssues(count)}`
                )
              }
            >
              <span className="flex items-center gap-2">
                <StatusIcon status={status} />
                {STATUS_LABELS[status]}
              </span>
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Root>

      <DropdownMenu.Root>
        <DropdownMenu.Trigger>
          <Button type="button" size="1" variant="soft" disabled={isBusy}>
            Priority
            <ChevronDownIcon aria-hidden="true" />
          </Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          {PRIORITIES.map((priority) => (
            <DropdownMenu.Item
              key={priority}
              onSelect={() =>
                runAction({ type: "priority", priority }, (count) =>
                  count === 0
                    ? "No issues needed updating"
                    : `Updated priority on ${pluralIssues(count)}`
                )
              }
            >
              <PriorityLabel priority={priority} />
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Root>

      <DropdownMenu.Root>
        <DropdownMenu.Trigger>
          <Button
            type="button"
            size="1"
            variant="soft"
            disabled={!canAssignAll || isBusy}
            title={
              !canAssignAll
                ? "Only the owner or author can assign all selected issues"
                : undefined
            }
          >
            Assignee
            <ChevronDownIcon aria-hidden="true" />
          </Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item
            onSelect={() =>
              runAction({ type: "assign", assignedToUserId: null }, (count) =>
                count === 0
                  ? "No issues needed updating"
                  : `Unassigned ${pluralIssues(count)}`
              )
            }
          >
            Unassigned
          </DropdownMenu.Item>
          {members.map((member) => {
            const memberLabel = member.name ?? member.email ?? "Someone";
            return (
              <DropdownMenu.Item
                key={member.id}
                onSelect={() =>
                  runAction(
                    { type: "assign", assignedToUserId: member.id },
                    (count) =>
                      count === 0
                        ? "No issues needed updating"
                        : `Assigned ${pluralIssues(count)}`
                  )
                }
              >
                <span className="flex items-center gap-2">
                  <MemberBadgeAvatar
                    userId={member.id}
                    name={memberLabel}
                    image={member.image}
                  />
                  <span className="max-w-[12rem] truncate">{memberLabel}</span>
                </span>
              </DropdownMenu.Item>
            );
          })}
        </DropdownMenu.Content>
      </DropdownMenu.Root>

      <DropdownMenu.Root>
        <DropdownMenu.Trigger>
          <Button
            type="button"
            size="1"
            variant="soft"
            disabled={isBusy || labels.length === 0}
            title={labels.length === 0 ? "No labels in this group" : undefined}
          >
            Add label
            <ChevronDownIcon aria-hidden="true" />
          </Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          {labels.map((label) => (
            <DropdownMenu.Item
              key={label.id}
              onSelect={() =>
                runAction({ type: "addLabel", labelId: label.id }, (count) =>
                  count === 0
                    ? "No issues needed updating"
                    : `Added "${label.name}" to ${pluralIssues(count)}`
                )
              }
            >
              <span className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: `var(--${label.color}-9)` }}
                />
                <span className="max-w-[12rem] truncate">{label.name}</span>
              </span>
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Root>

      <DropdownMenu.Root>
        <DropdownMenu.Trigger>
          <Button
            type="button"
            size="1"
            variant="soft"
            disabled={isBusy || labels.length === 0}
            title={labels.length === 0 ? "No labels in this group" : undefined}
          >
            Remove label
            <ChevronDownIcon aria-hidden="true" />
          </Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          {labels.map((label) => (
            <DropdownMenu.Item
              key={label.id}
              onSelect={() =>
                runAction({ type: "removeLabel", labelId: label.id }, (count) =>
                  count === 0
                    ? "No issues needed updating"
                    : `Removed "${label.name}" from ${pluralIssues(count)}`
                )
              }
            >
              <span className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: `var(--${label.color}-9)` }}
                />
                <span className="max-w-[12rem] truncate">{label.name}</span>
              </span>
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Root>

      <Popover.Root
        open={dueOpen}
        onOpenChange={(open) => {
          setDueOpen(open);
          if (!open) setDueInput("");
        }}
      >
        <Popover.Trigger>
          <Button type="button" size="1" variant="soft" disabled={isBusy}>
            Due date
            <ChevronDownIcon aria-hidden="true" />
          </Button>
        </Popover.Trigger>
        <Popover.Content
          size="1"
          align="start"
          width="240px"
          className="border border-[--gray-6] bg-[--color-panel-solid] text-[--gray-12]"
        >
          <Flex direction="column" gap="2">
            <Text as="label" htmlFor={dueInputId} size="1" weight="bold">
              Set due date
            </Text>
            <input
              id={dueInputId}
              type="date"
              value={dueInput}
              onChange={(event) => {
                if (!event.target.validity.badInput) {
                  setDueInput(event.target.value);
                }
              }}
              disabled={isBusy}
              className="w-full rounded border border-[--gray-7] bg-[--color-surface] px-2 py-1.5 text-sm text-[--gray-12] focus:border-[--accent-8] focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
            />
            <Flex justify="between" gap="2" pt="1">
              <Button
                type="button"
                size="1"
                variant="soft"
                color="gray"
                disabled={isBusy}
                onClick={clearDueDate}
              >
                Clear due date
              </Button>
              <Button
                type="button"
                size="1"
                disabled={isBusy || !isValidDue}
                onClick={applyDueDate}
              >
                Apply
              </Button>
            </Flex>
          </Flex>
        </Popover.Content>
      </Popover.Root>

      <ConfirmDialog
        title={`Delete ${pluralIssues(selectedIds.length)}?`}
        description="This permanently deletes the selected issues, along with their comments and attachments."
        confirmLabel="Delete"
        onConfirm={deleteSelected}
        trigger={
          <Button
            type="button"
            size="1"
            variant="soft"
            color="red"
            disabled={!canDeleteAll || isBusy}
            title={
              !canDeleteAll
                ? "Only the owner or author can delete all selected issues"
                : undefined
            }
          >
            Delete
          </Button>
        }
      />

      <Button
        type="button"
        size="1"
        variant="ghost"
        color="gray"
        disabled={isBusy}
        onClick={onClear}
        className="ml-auto"
      >
        Clear
      </Button>
    </div>
  );
};

export default BulkActionBar;
