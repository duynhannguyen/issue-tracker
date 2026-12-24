"use client";

import type { Status } from "@prisma/client";
import { DragDropContext, Draggable, Droppable } from "@hello-pangea/dnd";
import type { DropResult } from "@hello-pangea/dnd";
import { Text } from "@radix-ui/themes";
import axios from "axios";
import classNames from "classnames";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import toast from "react-hot-toast";
import { PriorityLabel, StatusIcon, UserAvatar } from "@/app/_components";
import { apiErrorMessage } from "@/app/helper/apiErrorMessage";
import {
  BOARD_LIMIT,
  type BoardColumn,
  type BoardIssue,
  moveIssue,
} from "@/lib/boardCards";
import { type IssueListQuery, issueQueryString } from "@/lib/issueQuery";
import { STATUS_COLORS, STATUS_LABELS } from "@/lib/labels";

type Props = { columns: BoardColumn[]; query: IssueListQuery };

/** One column for each status. A card dragged to another column changes its status. */
const Board = ({ columns, query }: Props) => {
  const router = useRouter();
  const [isSaving, startSaving] = useTransition();
  // The moved card while saving, then whatever the server says again.
  const [shown, showMove] = useOptimistic(
    columns,
    (state, move: { issueId: number; to: Status }) =>
      moveIssue(state, move.issueId, move.to)
  );

  const onDragEnd = ({ draggableId, source, destination }: DropResult) => {
    if (!destination || destination.droppableId === source.droppableId) return;
    const issueId = Number(draggableId);
    const to = destination.droppableId as Status;
    startSaving(async () => {
      showMove({ issueId, to });
      try {
        await axios.patch(`/api/issue/${issueId}`, { status: to });
        router.refresh();
      } catch (error) {
        toast.error(apiErrorMessage(error));
      }
    });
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
                      isLocked={isSaving}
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
  isLocked,
}: {
  issue: BoardIssue;
  index: number;
  isLocked: boolean;
}) => {
  const name = issue.assignee && (issue.assignee.name ?? issue.assignee.email);
  return (
    <Draggable
      draggableId={String(issue.id)}
      index={index}
      isDragDisabled={!issue.canMove || isLocked}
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
          <Link
            href={`/issues/${issue.id}`}
            className="block font-medium [overflow-wrap:anywhere] hover:underline"
          >
            {issue.title}
          </Link>
          <div className="flex items-center justify-between gap-2">
            <PriorityLabel priority={issue.priority} />
            {name ? (
              <span className="flex min-w-0 items-center gap-1.5 text-sm">
                <UserAvatar name={name} image={issue.assignee?.image} />
                <span className="max-w-[6rem] truncate">{name}</span>
              </span>
            ) : (
              <Text size="1" color="gray">
                Unassigned
              </Text>
            )}
          </div>
        </li>
      )}
    </Draggable>
  );
};

export default Board;
