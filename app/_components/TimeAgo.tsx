"use client";
import { VisuallyHidden } from "@radix-ui/themes";
import { format } from "date-fns";
import { useEffect, useState } from "react";
import { timeAgo } from "../helper/timeAgo";

const TICK_MS = 60_000;

/** "5m ago", with the full date on hover and for screen readers. */
const TimeAgo = ({ date }: { date: string }) => {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), TICK_MS);
    return () => clearInterval(id);
  }, []);

  const fullDate = format(new Date(date), "PPp");

  return (
    <time dateTime={date} title={fullDate}>
      {timeAgo(date, now)}
      <VisuallyHidden> ({fullDate})</VisuallyHidden>
    </time>
  );
};

export default TimeAgo;
