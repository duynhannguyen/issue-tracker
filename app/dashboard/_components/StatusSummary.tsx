import { Text } from "@radix-ui/themes";
import type { ReactNode } from "react";
import { StatusBar, StatusIcon } from "@/app/_components";
import { STATUS_COLORS, STATUS_LABELS, STATUSES } from "@/lib/labels";
import type { StatusCounts } from "@/lib/overview";

type Props = { counts: StatusCounts; assignedCount: number };

/** The numbers over all groups. */
const StatusSummary = ({ counts, assignedCount }: Props) => (
  <section aria-label="All groups" className="panel space-y-4 p-4">
    <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
      {STATUSES.map((status) => (
        <Stat
          key={status}
          label={
            <Text
              color={STATUS_COLORS[status]}
              className="flex items-center gap-1.5"
            >
              <StatusIcon status={status} />
              {STATUS_LABELS[status]}
            </Text>
          }
          value={counts[status]}
        />
      ))}
      <Stat label="Assigned to you" value={assignedCount} />
    </dl>
    <StatusBar counts={counts} />
  </section>
);

const Stat = ({ label, value }: { label: ReactNode; value: number }) => (
  <div>
    <dt className="text-sm font-medium">{label}</dt>
    <dd className="text-3xl font-bold">{value}</dd>
  </div>
);

export default StatusSummary;
