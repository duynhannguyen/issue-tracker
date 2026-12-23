import { STATUS_COLORS, STATUSES } from "@/lib/labels";
import type { StatusCounts } from "@/lib/overview";

/** The share of each status. The numbers are always next to it as text. */
const StatusBar = ({ counts }: { counts: StatusCounts }) => (
  <div
    aria-hidden
    className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-[--gray-4]"
  >
    {STATUSES.filter((status) => counts[status] > 0).map((status) => (
      <div
        key={status}
        className="min-w-[4px]"
        style={{
          flexGrow: counts[status],
          backgroundColor: `var(--${STATUS_COLORS[status]}-9)`,
        }}
      />
    ))}
  </div>
);

export default StatusBar;
