import type { NotificationDto } from "@/lib/notifications";

/**
 * The newest unread notification in `next` that `previous` didn't have yet. Ids
 * only go up, so "new" means a larger id than any in `previous`.
 */
export function newestUnseen(
  previous: NotificationDto[] | undefined,
  next: NotificationDto[]
): NotificationDto | null {
  // Without an earlier list there is no telling what is new.
  if (!previous) return null;
  const lastSeenId = Math.max(0, ...previous.map((n) => n.id));
  const unseen = next.filter((n) => !n.read && n.id > lastSeenId);
  return unseen.sort((a, b) => b.id - a.id)[0] ?? null;
}
