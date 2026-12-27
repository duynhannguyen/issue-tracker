import type { Status } from "@prisma/client";
import { Badge } from "@radix-ui/themes";
import { AlertCircle, Calendar } from "lucide-react";
import {
  formatCalendarDate,
  formatDueDate,
  getDueDateState,
} from "@/lib/dueDate";

type DueDateBadgeProps = {
  dueDate: string | null;
  status: Status;
  todayIso?: string;
};

const DueDateBadge = ({ dueDate, status, todayIso }: DueDateBadgeProps) => {
  if (!dueDate) return null;

  const state = getDueDateState(dueDate, status, todayIso);
  const color =
    state === "overdue" ? "red" : state === "soon" ? "amber" : "gray";
  const Icon = state === "overdue" ? AlertCircle : Calendar;
  const label = formatDueDate(dueDate, { status, todayIso });

  return (
    <Badge
      variant="soft"
      color={color}
      size="1"
      title={`Due ${formatCalendarDate(dueDate)}`}
      className="whitespace-nowrap"
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </Badge>
  );
};

export default DueDateBadge;
