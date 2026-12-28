# Weekly summary modal — design

## Intent

A signed-in user sees their last week's work without looking for it. The goal
is a little motivation, the same as the "My week" page.

## Goals

- On the first page of a new week, a dialog shows last week: tasks done, the
  difference from the week before, the streak, and the tasks in progress and
  not started now.
- Closing it (close icon, "Close", "See My week", Escape) hides it until next
  Monday, Vietnam time.
- With nothing done last week it still shows, with "A new week, a fresh start".

## Non-goals

- Remembering the dismissal across devices. No database change.
- Email or push reminders.

## Anti-goals

- The dialog must never block the app when its data fails to load.

## Approaches

1. `localStorage`, keyed by user id (chosen): no migration; another device
   shows the dialog once more.
2. A column on the user: shared by all devices, but needs a production
   migration.

## Decisions

- Data comes from `getWeekly` for the previous week, through one signed-in API
  route. The stored value is the Monday of the current week.
- No dialog for signed-out visitors, or on the "My week" page itself (that
  visit counts as seen only if the user closes a dialog, so it shows on the
  next page).
