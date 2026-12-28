import { Badge } from "@radix-ui/themes";
import type { LabelDto } from "@/lib/issueLabelsConstants";

type LabelBadgeProps = {
  label: LabelDto;
  size?: "1" | "2";
};

const LabelBadge = ({ label, size = "1" }: LabelBadgeProps) => (
  <Badge
    variant="soft"
    color={label.color}
    radius="full"
    size={size}
    title={label.name}
    className="max-w-full"
  >
    <span
      aria-hidden="true"
      className="h-1.5 w-1.5 shrink-0 rounded-full"
      style={{ backgroundColor: `var(--${label.color}-9)` }}
    />
    <span className="truncate">{label.name}</span>
  </Badge>
);

export default LabelBadge;
