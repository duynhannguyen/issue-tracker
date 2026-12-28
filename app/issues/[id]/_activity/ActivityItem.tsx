import { Text } from "@radix-ui/themes";
import type { ReactNode } from "react";
import { TimeAgo } from "@/app/_components";

type Props = {
  marker: ReactNode;
  name: string;
  text: string;
  date: string;
};

/** One line of the timeline: who did what, and when. */
const ActivityItem = ({ marker, name, text, date }: Props) => (
  <li tabIndex={-1} className="flex items-center gap-2 px-3">
    <span aria-hidden="true" className="flex w-8 shrink-0 items-center justify-center">
      {marker}
    </span>
    <Text size="2" color="gray" className="min-w-0">
      <Text weight="medium" highContrast>
        {name}
      </Text>{" "}
      {text} · <TimeAgo date={date} />
    </Text>
  </li>
);

export default ActivityItem;
