import { VisuallyHidden } from "@radix-ui/themes";
import { format } from "date-fns";
import { timeAgo } from "../helper/timeAgo";

/** "5m ago", with the full date on hover and for screen readers. */
const TimeAgo = ({ date }: { date: string }) => {
  const fullDate = format(new Date(date), "PPp");

  return (
    <time dateTime={date} title={fullDate}>
      {timeAgo(date, new Date())}
      <VisuallyHidden> ({fullDate})</VisuallyHidden>
    </time>
  );
};

export default TimeAgo;
