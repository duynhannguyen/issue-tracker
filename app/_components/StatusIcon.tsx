import type { Status } from "@prisma/client";
import classNames from "classnames";
import { Circle, CircleCheck, Contrast, type LucideIcon } from "lucide-react";

const ICONS: Record<Status, LucideIcon> = {
  OPEN: Circle,
  IN_PROGRESS: Contrast, // a half-filled circle
  CLOSED: CircleCheck,
};

/** Always next to the status in words, so screen readers skip it. */
const StatusIcon = ({ status }: { status: Status }) => {
  const Icon = ICONS[status];
  return (
    <Icon
      aria-hidden
      size={14}
      strokeWidth={2.5}
      className={classNames(
        "shrink-0",
        status === "IN_PROGRESS" && "[&>path]:fill-current"
      )}
    />
  );
};

export default StatusIcon;
