import type { Status } from "@prisma/client";
import { Badge } from "@radix-ui/themes";
import { STATUS_COLORS, STATUS_LABELS } from "@/lib/labels";
import StatusIcon from "./StatusIcon";

const StatusBadge = ({ status }: { status: Status }) => (
  <Badge color={STATUS_COLORS[status]} variant="surface">
    <StatusIcon status={status} />
    {STATUS_LABELS[status]}
  </Badge>
);

export default StatusBadge;
