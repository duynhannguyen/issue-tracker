import {
  differenceInDays,
  differenceInHours,
  differenceInMinutes,
  format,
} from "date-fns";

/** "5m ago", or the date after a week. */
export function timeAgo(date: string, now: Date): string {
  const then = new Date(date);
  const minutes = differenceInMinutes(now, then);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;

  const hours = differenceInHours(now, then);
  if (hours < 24) return `${hours}h ago`;

  const days = differenceInDays(now, then);
  if (days < 7) return `${days}d ago`;

  const sameYear = then.getFullYear() === now.getFullYear();
  return format(then, sameYear ? "MMM d" : "MMM d, yyyy");
}
