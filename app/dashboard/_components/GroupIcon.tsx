import type { Group } from "@prisma/client";
import { firstLetter } from "@/app/helper/firstLetter";
import { readableTextColor } from "@/lib/color";

/** The first letter of the group on its color. */
const GroupIcon = ({ group }: { group: Pick<Group, "name" | "color"> }) => (
  <span
    aria-hidden
    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg font-bold ring-1 ring-inset ring-black/10"
    style={{
      backgroundColor: group.color,
      color: readableTextColor(group.color),
    }}
  >
    {firstLetter(group.name)}
  </span>
);

export default GroupIcon;
