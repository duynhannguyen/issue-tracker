"use client";

import type { Priority } from "@prisma/client";
import { Select } from "@radix-ui/themes";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PriorityLabel } from "@/app/_components";
import { ASSIGNEE_ME } from "@/lib/bulkConstants";
import { DUE_FILTERS, DUE_SOON_DAYS, type DueFilter } from "@/lib/dueDate";
import type { MemberDto } from "@/lib/groups";
import type { LabelDto } from "@/lib/issueLabelsConstants";
import {
  hasActiveFilters,
  type IssueListQuery,
  issueQueryString,
} from "@/lib/issueQuery";
import { PRIORITIES, UNASSIGNED_VALUE } from "@/lib/labels";

const ALL_VALUE = "__all__";

const DUE_FILTER_LABELS: Record<DueFilter, string> = {
  overdue: "Overdue",
  soon: `Due in ${DUE_SOON_DAYS} days`,
  none: "No due date",
};

type FilterBarProps = {
  query: IssueListQuery;
  groupId: number;
  listPath: string;
  labels: LabelDto[];
  members: MemberDto[];
};

/** Priority, assignee, label, and due-date filters stored in the URL. */
const FilterBar = ({ query, listPath, labels, members }: FilterBarProps) => {
  const router = useRouter();

  const updateFilter = (change: Partial<IssueListQuery>) => {
    const qs = issueQueryString(query, { ...change, page: 1 });
    router.push(listPath + qs);
  };

  const clearHref =
    listPath +
    issueQueryString(query, {
      q: undefined,
      priority: undefined,
      assignee: undefined,
      label: undefined,
      due: undefined,
      page: 1,
    });
  const hasUnknownAssignee =
    query.assignee !== undefined &&
    query.assignee !== ALL_VALUE &&
    query.assignee !== ASSIGNEE_ME &&
    query.assignee !== UNASSIGNED_VALUE &&
    !members.some((member) => member.id === query.assignee);
  const hasUnknownLabel =
    query.label !== undefined &&
    !labels.some((label) => label.id === query.label);

  return (
    <div
      role="group"
      aria-label="Filter issues"
      className="flex flex-wrap items-center gap-2"
    >
      <Select.Root
        value={query.priority ?? ALL_VALUE}
        onValueChange={(value) =>
          updateFilter({
            priority: value === ALL_VALUE ? undefined : (value as Priority),
          })
        }
      >
        <Select.Trigger
          variant="surface"
          aria-label="Filter by priority"
          className="min-w-[8.5rem]"
        />
        <Select.Content>
          <Select.Item value={ALL_VALUE}>All priorities</Select.Item>
          {PRIORITIES.map((priority) => (
            <Select.Item key={priority} value={priority}>
              <PriorityLabel priority={priority} />
            </Select.Item>
          ))}
        </Select.Content>
      </Select.Root>

      <Select.Root
        value={query.assignee ?? ALL_VALUE}
        onValueChange={(value) =>
          updateFilter({
            assignee: value === ALL_VALUE ? undefined : value,
          })
        }
      >
        <Select.Trigger
          variant="surface"
          aria-label="Filter by assignee"
          className="min-w-[9rem] max-w-[14rem]"
        />
        <Select.Content>
          <Select.Item value={ALL_VALUE}>All assignees</Select.Item>
          <Select.Item value={ASSIGNEE_ME}>Assigned to me</Select.Item>
          <Select.Item value={UNASSIGNED_VALUE}>Unassigned</Select.Item>
          {members.map((member) => (
            <Select.Item key={member.id} value={member.id}>
              {member.name ?? member.email ?? "Someone"}
            </Select.Item>
          ))}
          {hasUnknownAssignee && query.assignee && (
            <Select.Item value={query.assignee}>Unknown assignee</Select.Item>
          )}
        </Select.Content>
      </Select.Root>

      <Select.Root
        value={query.label !== undefined ? String(query.label) : ALL_VALUE}
        onValueChange={(value) =>
          updateFilter({
            label: value === ALL_VALUE ? undefined : Number(value),
          })
        }
      >
        <Select.Trigger
          variant="surface"
          aria-label="Filter by label"
          className="min-w-[8rem] max-w-[14rem]"
        />
        <Select.Content>
          <Select.Item value={ALL_VALUE}>All labels</Select.Item>
          {labels.map((label) => (
            <Select.Item key={label.id} value={String(label.id)}>
              <span className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: `var(--${label.color}-9)` }}
                />
                <span className="max-w-[11rem] truncate">{label.name}</span>
              </span>
            </Select.Item>
          ))}
          {hasUnknownLabel && query.label !== undefined && (
            <Select.Item value={String(query.label)}>Unknown label</Select.Item>
          )}
        </Select.Content>
      </Select.Root>

      <Select.Root
        value={query.due ?? ALL_VALUE}
        onValueChange={(value) =>
          updateFilter({
            due: value === ALL_VALUE ? undefined : (value as DueFilter),
          })
        }
      >
        <Select.Trigger
          variant="surface"
          aria-label="Filter by due date"
          className="min-w-[8.5rem]"
        />
        <Select.Content>
          <Select.Item value={ALL_VALUE}>Any due date</Select.Item>
          {DUE_FILTERS.map((due) => (
            <Select.Item key={due} value={due}>
              {DUE_FILTER_LABELS[due]}
            </Select.Item>
          ))}
        </Select.Content>
      </Select.Root>

      {hasActiveFilters(query) && (
        <Link
          href={clearHref}
          className="whitespace-nowrap px-1 text-sm text-[--gray-11] hover:underline"
        >
          Clear filters
        </Link>
      )}
    </div>
  );
};

export default FilterBar;
