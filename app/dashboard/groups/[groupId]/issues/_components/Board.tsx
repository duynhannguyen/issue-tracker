"use client";

import type { Priority, Status } from "@prisma/client";
import { DragDropContext, Draggable, Droppable } from "@hello-pangea/dnd";
import type { DropResult } from "@hello-pangea/dnd";
import { Badge, Text } from "@radix-ui/themes";
import axios from "axios";
import classNames from "classnames";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import toast from "react-hot-toast";
import { DueDateBadge, LabelBadge, StatusIcon } from "@/app/_components";
import { apiErrorMessage } from "@/app/helper/apiErrorMessage";
import {
  assignIssue,
  BOARD_LIMIT,
  type BoardColumn,
  type BoardIssue,
  changePriority,
  moveIssue,
} from "@/lib/boardCards";
import type { MemberDto } from "@/lib/groups";
import { MAX_VISIBLE_CARD_LABELS } from "@/lib/issueLabelsConstants";
import { type IssueListQuery, issueQueryString } from "@/lib/issueQuery";
import { STATUS_COLORS, STATUS_LABELS, UNASSIGNED_VALUE } from "@/lib/labels";
import { AssigneeMenu, PriorityMenu, StatusMenu } from "./IssueMenus";

type Props = {
  columns: BoardColumn[];
  query: IssueListQuery;
  groupId: number;
  members: MemberDto[];
  todayIso: string;
};

type OptimisticAction =
  | { type: "move"; issueId: number; to: Status }
  | { type: "priority"; issueId: number; priority: Priority }
  | {
      type: "assign";
      issueId: number;
      assignedToUserId: string | null;
      assignee: BoardIssue["assignee"];
    };

/** One column for each status. Cards can be dragged or updated inline. */
const Board = ({ columns, query, members, todayIso }: Props) => {
  const router = useRouter();
  const [, startSaving] = useTransition();
  // The optimistic change while saving, then whatever the server says again.
  const [shown, applyOptimistic] = useOptimistic(
    columns,
    (state, action: OptimisticAction) => {
      if (action.type === "move") {
        return moveIssue(state, action.issueId, action.to);
      }
      if (action.type === "priority") {
        return changePriority(state, action.issueId, action.priority);
      }
      return assignIssue(
        state,
        action.issueId,
        action.assignedToUserId,
        action.assignee
      );
    }
  );

  const updateStatus = (issueId: number, from: Status, to: Status) => {
    if (to === from) return;
    startSaving(async () => {
      applyOptimistic({ type: "move", issueId, to });
      try {
        await axios.patch(`/api/issue/${issueId}`, { status: to });
        toast.success("Status updated");
        router.refresh();
      } catch (error) {
        toast.error(apiErrorMessage(error));
      }
    });
  };

  const updatePriority = (
    issueId: number,
    from: Priority,
    priority: Priority
  ) => {
    if (priority === from) return;
    startSaving(async () => {
      applyOptimistic({ type: "priority", issueId, priority });
      try {
        await axios.patch(`/api/issue/${issueId}`, { priority });
        toast.success("Priority updated");
        router.refresh();
      } catch (error) {
        toast.error(apiErrorMessage(error));
      }
    });
  };

  const updateAssignee = (issue: BoardIssue, value: string) => {
    const userId = value === UNASSIGNED_VALUE ? null : value;
    if (userId === issue.assignedToUserId) return;
    const picked = userId
      ? (members.find((m) => m.id === userId) ?? null)
      : null;
    const assignee = picked
      ? { name: picked.name, email: picked.email, image: picked.image }
      : null;
    startSaving(async () => {
      applyOptimistic({
        type: "assign",
        issueId: issue.id,
        assignedToUserId: userId,
        assignee,
      });
      try {
        await axios.patch(`/api/issue/${issue.id}`, {
          assignedToUserId: userId,
        });
        toast.success("Assignee updated");
        router.refresh();
      } catch (error) {
        toast.error(apiErrorMessage(error));
      }
    });
  };

  const onDragEnd = ({ draggableId, source, destination }: DropResult) => {
    if (!destination || destination.droppableId === source.droppableId) return;
    updateStatus(
      Number(draggableId),
      source.droppableId as Status,
      destination.droppableId as Status
    );
  };

  return (
    <DragDropContext onDragEnd={onDragEnd}>
      <div className="grid items-start gap-4 md:grid-cols-3">
        {shown.map((column) => (
          <section
            key={column.status}
            aria-label={STATUS_LABELS[column.status]}
            className="panel min-w-0"
          >
            <Text
              as="div"
              size="2"
              weight="medium"
              color={STATUS_COLORS[column.status]}
              className="flex items-center gap-1.5 border-b border-[--gray-6] px-3 py-2"
            >
              <StatusIcon status={column.status} />
              {STATUS_LABELS[column.status]}
              <span className="ml-auto text-[--gray-11]">{column.total}</span>
            </Text>
            <Droppable droppableId={column.status}>
              {(provided, snapshot) => (
                <ul
                  ref={provided.innerRef}
                  {...provided.droppableProps}
                  className={classNames(
                    "min-h-[5rem] space-y-2 p-2 transition-colors",
                    snapshot.isDraggingOver && "bg-[--gray-3]"
                  )}
                >
                  {column.issues.map((issue, index) => (
                    <Card
                      key={issue.id}
                      issue={issue}
                      index={index}
                      members={members}
                      todayIso={todayIso}
                      onStatusChange={(to) =>
                        updateStatus(issue.id, issue.status, to)
                      }
                      onPriorityChange={(priority) =>
                        updatePriority(issue.id, issue.priority, priority)
                      }
                      onAssigneeChange={(value) => updateAssignee(issue, value)}
                    />
                  ))}
                  {provided.placeholder}
                  {column.total === 0 && (
                    <li className="px-1 py-2 text-sm text-[--gray-11]">
                      No issues
                    </li>
                  )}
                </ul>
              )}
            </Droppable>
            {column.total > BOARD_LIMIT && (
              <Text
                as="div"
                size="1"
                color="gray"
                className="border-t border-[--gray-6] px-3 py-2"
              >
                Showing {column.issues.length} of {column.total}.{" "}
                <Link
                  href={
                    issueQueryString(query, {
                      view: "list",
                      status: column.status,
                      page: 1,
                    }) || "?"
                  }
                  className="underline"
                >
                  See all in the list
                </Link>
              </Text>
            )}
          </section>
        ))}
      </div>
    </DragDropContext>
  );
};

const Card = ({
  issue,
  index,
  members,
  todayIso,
  onStatusChange,
  onPriorityChange,
  onAssigneeChange,
}: {
  issue: BoardIssue;
  index: number;
  members: MemberDto[];
  todayIso: string;
  onStatusChange: (status: Status) => void;
  onPriorityChange: (priority: Priority) => void;
  onAssigneeChange: (value: string) => void;
}) => {
  const visibleLabels = issue.labels.slice(0, MAX_VISIBLE_CARD_LABELS);
  const hiddenLabels = issue.labels.slice(MAX_VISIBLE_CARD_LABELS);

  return (
    <Draggable
      draggableId={String(issue.id)}
      index={index}
      isDragDisabled={!issue.canMove}
    >
      {(provided, snapshot) => (
        <li
          ref={provided.innerRef}
          {...provided.draggableProps}
          {...provided.dragHandleProps}
          className={classNames(
            "space-y-2 rounded-lg border border-[--gray-6] bg-[--color-panel-solid] p-3",
            snapshot.isDragging ? "shadow-lg" : "shadow-sm"
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <Link
              href={`/issues/${issue.id}`}
              className="min-w-0 font-medium [overflow-wrap:anywhere] hover:underline"
            >
              {issue.title}
            </Link>
            <StatusMenu
              status={issue.status}
              canEdit={issue.canMove}
              onChange={onStatusChange}
            />
          </div>
          {(issue.labels.length > 0 || issue.dueDate) && (
            <div className="flex flex-wrap items-center gap-1.5">
              {visibleLabels.map((label) => (
                <LabelBadge key={label.id} label={label} size="1" />
              ))}
              {hiddenLabels.length > 0 && (
                <Badge
                  variant="soft"
                  color="gray"
                  radius="full"
                  size="1"
                  title={hiddenLabels.map((label) => label.name).join(", ")}
                >
                  +{hiddenLabels.length}
                </Badge>
              )}
              <DueDateBadge
                dueDate={issue.dueDate}
                status={issue.status}
                todayIso={todayIso}
              />
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <PriorityMenu
              priority={issue.priority}
              canEdit={issue.canMove}
              onChange={onPriorityChange}
            />
            <AssigneeMenu
              assignedToUserId={issue.assignedToUserId}
              assignee={issue.assignee}
              canAssign={issue.canAssign}
              members={members}
              onChange={onAssigneeChange}
            />
          </div>
        </li>
      )}
    </Draggable>
  );
};

export default Board;
