# My week

**Intent.** Each person sees how many tasks they finished this week, as a bit of
motivation. It is not a report for other people.

**Goals.** A `/dashboard/week` page: the done count, the change from the week
before, a streak of weeks, a chart of 8 weeks, the done tasks, and smaller
numbers for newly assigned, in progress and not started. Past weeks can be opened.

**Non-goals.** Team statistics, copy or export, group filter, database changes.

**Rules.**
- Only issues assigned to the user now, in groups they are a member of.
- The last status counts. Done: closed now, and the last change to closed is in
  the week. A reopened issue is not done.
- An old closed issue with no history uses its last update.
- Newly assigned: the last assignment to the user (or the creation) is in the week.
- In progress and not started are current numbers, shown for the current week only.
- Streak: weeks in a row with at least 1 done, ending at the shown week. A current
  week with nothing done yet does not break it.
- Weeks run Monday to Sunday, Vietnam time (UTC+7).

**Approaches.** Computed from the saved history (chosen: no migration, past weeks
work). Weekly snapshots (rejected: migration, no past data). A block on the
Overview page (rejected: that page is full).
