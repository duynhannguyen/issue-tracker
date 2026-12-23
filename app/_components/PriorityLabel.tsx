import type { Priority } from "@prisma/client";
import { Text } from "@radix-ui/themes";
import { PRIORITY_LABELS } from "@/lib/labels";

const BARS: Record<Priority, number> = { LOW: 1, MEDIUM: 2, HIGH: 3 };

/** Plain text, so that it doesn't look like a status. Only High has a color. */
const PriorityLabel = ({ priority }: { priority: Priority }) => {
  const isHigh = priority === "HIGH";

  return (
    <Text
      size="2"
      color={isHigh ? "red" : "gray"}
      weight={isHigh ? "medium" : "regular"}
      className="inline-flex items-center gap-1.5 whitespace-nowrap"
    >
      <svg
        aria-hidden
        width="14"
        height="14"
        viewBox="0 0 14 14"
        fill="currentColor"
        className="shrink-0"
      >
        {[1, 2, 3].map((bar) => (
          <rect
            key={bar}
            x={bar * 5 - 5}
            y={12 - bar * 4}
            width="3"
            height={bar * 4 + 1}
            rx="1"
            opacity={bar <= BARS[priority] ? 1 : 0.25}
          />
        ))}
      </svg>
      {PRIORITY_LABELS[priority]}
    </Text>
  );
};

export default PriorityLabel;
