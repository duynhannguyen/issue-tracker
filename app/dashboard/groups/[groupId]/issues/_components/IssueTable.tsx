"use client";

import type { Priority, Status } from "@prisma/client";
import { ArrowDownIcon, ArrowUpIcon } from "@radix-ui/react-icons";
import { Badge, Table, Text } from "@radix-ui/themes";
import axios from "axios";
import classNames from "classnames";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useMemo,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from "react";
import toast from "react-hot-toast";
import { DueDateBadge, LabelBadge } from "@/app/_components";
import { apiErrorMessage } from "@/app/helper/apiErrorMessage";
import type { MemberDto } from "@/lib/groups";
import {
  type LabelDto,
  MAX_VISIBLE_CARD_LABELS,
} from "@/lib/issueLabelsConstants";
import {
  type IssueListQuery,
  issueQueryString,
  type SortField,
} from "@/lib/issueQuery";
import { UNASSIGNED_VALUE } from "@/lib/labels";
import BulkActionBar from "./BulkActionBar";
import { AssigneeMenu, PriorityMenu, StatusMenu } from "./IssueMenus";

export type IssueTableRow = {
  id: number;
  title: string;
  status: Status;
  priority: Priority;
  authorName: string | null;
  assignedToUserId: string | null;
  assignee: {
    name: string | null;
    email: string | null;
    image: string | null;
  } | null;
  dueDate: string | null;
  labels: LabelDto[];
  canEdit: boolean;
  canAssign: boolean;
  canDelete: boolean;
  createdAtLabel: string;
};

type Props = {
  query: IssueListQuery;
  groupId: number;
  issues: IssueTableRow[];
  labels: LabelDto[];
  members: MemberDto[];
  todayIso: string;
};

type OptimisticAction =
  | { type: "status"; issueId: number; status: Status }
  | { type: "priority"; issueId: number; priority: Priority }
  | {
      type: "assign";
      issueId: number;
      assignedToUserId: string | null;
      assignee: IssueTableRow["assignee"];
    };

// On phones the first column shows the status, priority, and due date too.
const WIDE_ONLY = "hidden md:table-cell";

const columns: { title: string; sort?: SortField; className?: string }[] = [
  { title: "Issue", sort: "title" },
  { title: "Status", sort: "status", className: WIDE_ONLY },
  { title: "Priority", sort: "priority", className: WIDE_ONLY },
  { title: "Assignee", className: WIDE_ONLY },
  { title: "Due", sort: "dueDate", className: WIDE_ONLY },
  { title: "Created", sort: "createdAt", className: WIDE_ONLY },
];

const IssueTable = ({
  issues,
  query,
  groupId,
  labels,
  members,
  todayIso,
}: Props) => {
  const router = useRouter();
  const [, startSaving] = useTransition();
  const selectAllRef = useRef<HTMLInputElement>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  // Prune stale IDs whenever rows or edit permissions change across pages/refreshes.
  const issuesKey = issues
    .map((issue) => `${issue.id}:${issue.canEdit ? 1 : 0}`)
    .join(",");
  const [prevIssuesKey, setPrevIssuesKey] = useState(issuesKey);
  if (issuesKey !== prevIssuesKey) {
    setPrevIssuesKey(issuesKey);
    const validIds = new Set(
      issues.filter((issue) => issue.canEdit).map((issue) => issue.id)
    );
    setSelectedIds((prev) => {
      if (prev.length === 0) return prev;
      const next = prev.filter((id) => validIds.has(id));
      return next.length === prev.length ? prev : next;
    });
  }

  const [shown, applyOptimistic] = useOptimistic(
    issues,
    (state, action: OptimisticAction) =>
      state.map((issue) => {
        if (issue.id !== action.issueId) return issue;
        if (action.type === "status") {
          return { ...issue, status: action.status };
        }
        if (action.type === "priority") {
          return { ...issue, priority: action.priority };
        }
        return {
          ...issue,
          assignedToUserId: action.assignedToUserId,
          assignee: action.assignee,
        };
      })
  );

  const editableIds = useMemo(
    () => issues.filter((issue) => issue.canEdit).map((issue) => issue.id),
    [issues]
  );
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const allSelected =
    editableIds.length > 0 && editableIds.every((id) => selectedSet.has(id));
  const someSelected =
    editableIds.length > 0 && editableIds.some((id) => selectedSet.has(id));

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someSelected && !allSelected;
    }
  }, [someSelected, allSelected]);

  const selectedRows = useMemo(
    () => issues.filter((issue) => selectedSet.has(issue.id)),
    [issues, selectedSet]
  );
  const canAssignAll =
    selectedRows.length > 0 && selectedRows.every((issue) => issue.canAssign);
  const canDeleteAll =
    selectedRows.length > 0 && selectedRows.every((issue) => issue.canDelete);

  const toggleAll = () => {
    setSelectedIds(allSelected ? [] : editableIds);
  };

  const toggleOne = (issueId: number) => {
    setSelectedIds((prev) =>
      prev.includes(issueId)
        ? prev.filter((id) => id !== issueId)
        : [...prev, issueId]
    );
  };

  const clearSelection = () => setSelectedIds([]);

  const updateStatus = (issueId: number, from: Status, status: Status) => {
    if (status === from) return;
    startSaving(async () => {
      applyOptimistic({ type: "status", issueId, status });
      try {
        await axios.patch(`/api/issue/${issueId}`, { status });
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

  const updateAssignee = (issue: IssueTableRow, value: string) => {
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

  return (
    <div className="flex flex-col gap-3">
      {selectedIds.length > 0 && (
        <BulkActionBar
          groupId={groupId}
          selectedIds={selectedIds}
          canAssignAll={canAssignAll}
          canDeleteAll={canDeleteAll}
          members={members}
          labels={labels}
          onDone={clearSelection}
          onClear={clearSelection}
        />
      )}
      <div
        role="region"
        aria-label="Issues"
        tabIndex={0}
        className="panel overflow-x-auto"
      >
        <Table.Root>
          <Table.Header className="bg-[--gray-2]">
            <Table.Row>
              <Table.ColumnHeaderCell className="w-10">
                <input
                  ref={selectAllRef}
                  type="checkbox"
                  aria-label="Select all editable issues"
                  checked={allSelected}
                  disabled={editableIds.length === 0}
                  onChange={toggleAll}
                  className="h-4 w-4 cursor-pointer accent-[--accent-9] disabled:cursor-not-allowed disabled:opacity-50"
                />
              </Table.ColumnHeaderCell>
              {columns.map(({ title, sort, className }) => {
                const sorted = query.orderBy === sort;
                const ascending = sorted && query.dir === "asc";
                return (
                  <Table.ColumnHeaderCell
                    key={title}
                    className={className}
                    aria-sort={
                      sorted
                        ? ascending
                          ? "ascending"
                          : "descending"
                        : undefined
                    }
                  >
                    {sort ? (
                      <Link
                        href={
                          issueQueryString(query, {
                            orderBy: sort,
                            dir: ascending ? "desc" : "asc",
                            page: 1,
                          }) || "?"
                        }
                        className="hover:underline"
                      >
                        {title}{" "}
                        {sorted &&
                          (ascending ? (
                            <ArrowUpIcon className="inline" aria-hidden />
                          ) : (
                            <ArrowDownIcon className="inline" aria-hidden />
                          ))}
                      </Link>
                    ) : (
                      title
                    )}
                  </Table.ColumnHeaderCell>
                );
              })}
            </Table.Row>
          </Table.Header>

          <Table.Body>
            {shown.map((issue) => {
              const visibleLabels = issue.labels.slice(
                0,
                MAX_VISIBLE_CARD_LABELS
              );
              const hiddenLabels = issue.labels.slice(MAX_VISIBLE_CARD_LABELS);
              const isSelected = selectedSet.has(issue.id);

              return (
                <Table.Row
                  key={issue.id}
                  align="center"
                  className={classNames(
                    "hover:bg-[--gray-2]",
                    isSelected && "bg-[--accent-2]"
                  )}
                >
                  <Table.Cell className="w-10">
                    <input
                      type="checkbox"
                      aria-label={`Select ${issue.title}`}
                      checked={isSelected}
                      disabled={!issue.canEdit}
                      onChange={() => toggleOne(issue.id)}
                      className="h-4 w-4 cursor-pointer accent-[--accent-9] disabled:cursor-not-allowed disabled:opacity-50"
                    />
                  </Table.Cell>
                  <Table.Cell className="space-y-1 [overflow-wrap:anywhere]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Link
                        href={`/issues/${issue.id}`}
                        className="font-medium hover:underline"
                      >
                        {issue.title}
                      </Link>
                      {visibleLabels.map((label) => (
                        <LabelBadge key={label.id} label={label} size="1" />
                      ))}
                      {hiddenLabels.length > 0 && (
                        <Badge
                          variant="soft"
                          color="gray"
                          radius="full"
                          size="1"
                          title={hiddenLabels
                            .map((label) => label.name)
                            .join(", ")}
                        >
                          +{hiddenLabels.length}
                        </Badge>
                      )}
                    </div>
                    <Text as="div" color="gray" size="1">
                      Created by {issue.authorName}
                    </Text>
                    <div className="flex flex-wrap items-center gap-3 pt-1 md:hidden">
                      <StatusMenu
                        status={issue.status}
                        canEdit={issue.canEdit}
                        variant="badge"
                        onChange={(status) =>
                          updateStatus(issue.id, issue.status, status)
                        }
                      />
                      <PriorityMenu
                        priority={issue.priority}
                        canEdit={issue.canEdit}
                        onChange={(priority) =>
                          updatePriority(issue.id, issue.priority, priority)
                        }
                      />
                      <DueDateBadge
                        dueDate={issue.dueDate}
                        status={issue.status}
                        todayIso={todayIso}
                      />
                    </div>
                  </Table.Cell>
                  <Table.Cell className={WIDE_ONLY}>
                    <StatusMenu
                      status={issue.status}
                      canEdit={issue.canEdit}
                      variant="badge"
                      onChange={(status) =>
                        updateStatus(issue.id, issue.status, status)
                      }
                    />
                  </Table.Cell>
                  <Table.Cell className={WIDE_ONLY}>
                    <PriorityMenu
                      priority={issue.priority}
                      canEdit={issue.canEdit}
                      onChange={(priority) =>
                        updatePriority(issue.id, issue.priority, priority)
                      }
                    />
                  </Table.Cell>
                  <Table.Cell className={WIDE_ONLY}>
                    <AssigneeMenu
                      assignedToUserId={issue.assignedToUserId}
                      assignee={issue.assignee}
                      canAssign={issue.canAssign}
                      members={members}
                      maxNameWidthClass="max-w-[8rem]"
                      onChange={(value) => updateAssignee(issue, value)}
                    />
                  </Table.Cell>
                  <Table.Cell
                    className={classNames(WIDE_ONLY, "whitespace-nowrap")}
                  >
                    {issue.dueDate ? (
                      <DueDateBadge
                        dueDate={issue.dueDate}
                        status={issue.status}
                        todayIso={todayIso}
                      />
                    ) : (
                      <span
                        className="text-[--gray-9]"
                        aria-label="No due date"
                      >
                        —
                      </span>
                    )}
                  </Table.Cell>
                  <Table.Cell
                    className={classNames(WIDE_ONLY, "whitespace-nowrap")}
                  >
                    {issue.createdAtLabel}
                  </Table.Cell>
                </Table.Row>
              );
            })}
          </Table.Body>
        </Table.Root>
      </div>
    </div>
  );
};

export default IssueTable;
