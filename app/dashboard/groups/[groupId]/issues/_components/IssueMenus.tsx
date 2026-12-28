"use client";

import type { Priority, Status } from "@prisma/client";
import { ChevronDownIcon } from "@radix-ui/react-icons";
import { Badge, DropdownMenu, Text } from "@radix-ui/themes";
import type { SyntheticEvent } from "react";
import { PriorityLabel, StatusIcon } from "@/app/_components";
import MemberBadgeAvatar from "@/app/_components/MemberBadgeAvatar";
import type { MemberDto } from "@/lib/groups";
import {
  PRIORITIES,
  STATUS_COLORS,
  STATUS_LABELS,
  STATUSES,
  UNASSIGNED_VALUE,
} from "@/lib/labels";

const stopDrag = (e: SyntheticEvent) => e.stopPropagation();

const triggerClass =
  "inline-flex shrink-0 items-center gap-0.5 rounded px-1 py-0.5 hover:bg-[--gray-3] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[--accent-8]";

export const StatusMenu = ({
  status,
  canEdit,
  variant = "icon",
  onChange,
}: {
  status: Status;
  canEdit: boolean;
  variant?: "icon" | "badge";
  onChange: (status: Status) => void;
}) => {
  if (!canEdit) {
    return variant === "badge" ? (
      <Badge color={STATUS_COLORS[status]} variant="surface">
        <StatusIcon status={status} />
        {STATUS_LABELS[status]}
      </Badge>
    ) : null;
  }

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger>
        <button
          type="button"
          aria-label="Change status"
          title={`Status: ${STATUS_LABELS[status]}`}
          onPointerDown={stopDrag}
          onClick={stopDrag}
          onKeyDown={stopDrag}
          className={
            variant === "badge"
              ? "inline-flex items-center gap-1 rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-[--accent-8]"
              : `${triggerClass} text-[--gray-11]`
          }
        >
          {variant === "badge" ? (
            <Badge color={STATUS_COLORS[status]} variant="surface">
              <StatusIcon status={status} />
              {STATUS_LABELS[status]}
              <ChevronDownIcon className="h-3 w-3 opacity-70" aria-hidden />
            </Badge>
          ) : (
            <>
              <StatusIcon status={status} />
              <ChevronDownIcon className="h-3 w-3 opacity-70" aria-hidden />
            </>
          )}
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end" onKeyDown={stopDrag}>
        <DropdownMenu.RadioGroup
          value={status}
          onValueChange={(value) => onChange(value as Status)}
        >
          {STATUSES.map((item) => (
            <DropdownMenu.RadioItem key={item} value={item}>
              <span className="flex items-center gap-2">
                <StatusIcon status={item} />
                {STATUS_LABELS[item]}
              </span>
            </DropdownMenu.RadioItem>
          ))}
        </DropdownMenu.RadioGroup>
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  );
};

export const PriorityMenu = ({
  priority,
  canEdit,
  onChange,
}: {
  priority: Priority;
  canEdit: boolean;
  onChange: (priority: Priority) => void;
}) => {
  if (!canEdit) return <PriorityLabel priority={priority} />;

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger>
        <button
          type="button"
          aria-label="Change priority"
          onPointerDown={stopDrag}
          onClick={stopDrag}
          onKeyDown={stopDrag}
          className={triggerClass}
        >
          <PriorityLabel priority={priority} />
          <ChevronDownIcon className="h-3 w-3 opacity-70" aria-hidden />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="start" onKeyDown={stopDrag}>
        <DropdownMenu.RadioGroup
          value={priority}
          onValueChange={(value) => onChange(value as Priority)}
        >
          {PRIORITIES.map((item) => (
            <DropdownMenu.RadioItem key={item} value={item}>
              <PriorityLabel priority={item} />
            </DropdownMenu.RadioItem>
          ))}
        </DropdownMenu.RadioGroup>
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  );
};

export const AssigneeMenu = ({
  assignedToUserId,
  assignee,
  canAssign,
  members,
  maxNameWidthClass = "max-w-[6rem]",
  onChange,
}: {
  assignedToUserId: string | null;
  assignee: {
    name: string | null;
    email: string | null;
    image: string | null;
  } | null;
  canAssign: boolean;
  members?: MemberDto[];
  maxNameWidthClass?: string;
  onChange: (value: string) => void;
}) => {
  const name = assignee && (assignee.name ?? assignee.email);
  const canHover = (!canAssign || !members) && Boolean(assignedToUserId);
  const content = name ? (
    <>
      <MemberBadgeAvatar
        userId={assignedToUserId}
        name={name}
        image={assignee.image}
        hoverCard={canHover}
      />
      <span className={`${maxNameWidthClass} truncate`}>{name}</span>
    </>
  ) : (
    <Text size="1" color="gray">
      Unassigned
    </Text>
  );

  if (!canAssign || !members) {
    return name ? (
      <span className="flex min-w-0 items-center gap-1.5 text-sm">
        {content}
      </span>
    ) : (
      content
    );
  }

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger>
        <button
          type="button"
          aria-label="Change assignee"
          onPointerDown={stopDrag}
          onClick={stopDrag}
          onKeyDown={stopDrag}
          className="inline-flex min-w-0 items-center gap-1 rounded px-1 py-0.5 text-sm hover:bg-[--gray-3] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[--accent-8]"
        >
          {content}
          <ChevronDownIcon className="h-3 w-3 shrink-0 opacity-70" aria-hidden />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end" onKeyDown={stopDrag}>
        <DropdownMenu.RadioGroup
          value={assignedToUserId ?? UNASSIGNED_VALUE}
          onValueChange={onChange}
        >
          <DropdownMenu.RadioItem value={UNASSIGNED_VALUE}>
            Unassigned
          </DropdownMenu.RadioItem>
          {members.map((member) => {
            const memberLabel = member.name ?? member.email ?? "Someone";
            return (
              <DropdownMenu.RadioItem key={member.id} value={member.id}>
                <span className="flex items-center gap-2">
                  <MemberBadgeAvatar
                    userId={member.id}
                    name={memberLabel}
                    image={member.image}
                  />
                  <span className="max-w-[12rem] truncate">{memberLabel}</span>
                </span>
              </DropdownMenu.RadioItem>
            );
          })}
        </DropdownMenu.RadioGroup>
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  );
};
