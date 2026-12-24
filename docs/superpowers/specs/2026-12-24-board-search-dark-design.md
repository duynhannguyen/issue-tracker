# Board, search and dark mode: design

Part 3 of the roadmap, second half. Draft of 2026-12-24, waiting for approval.
The first half is `2026-12-23-ui-design.md`, which left these three out.

## Problem

- Issues are only a table. A recruiter cannot see the flow of work or change a
  status without opening each issue.
- A group with many issues has no way to find one.
- The app is light only. Many people use a dark system theme.

## Design

**Search.** The group page gets a search box. It looks for the text in the title
and in the description, ignoring case. The text goes in the URL as `q`, so a
search can be shared and the Back button works. A search keeps the status filter
and the sort order, and goes back to page 1. The tiles count only issues that
match the search, so the numbers add up to the table. A search of only spaces is
no search. A search is cut to 100 letters. `%`, `_` and `\` are plain letters.

**Board.** A switch next to the search box changes the group page between List
and Board (`view=board` in the URL, List is the default). The board has one column
per status. A card shows the title, the priority and the assignee, and links to
the issue. Dragging a card to another column saves the new status with the
existing `PATCH /api/issue/[id]`. The card moves at once and goes back with an
error toast if the save fails. Only people who may edit the issue (owner, author
or assignee) can drag it, and the server still checks. Cards keep one order in
every column: High priority first, then the newest. There is no hand sorting, so
there is no new column in the database. A column shows at most 30 cards and says
"Showing 30 of N" with a link to the list. The board ignores status filter, sort
order and page. On phones the columns stack. Dragging also works with the
keyboard, which the library gives.

**Dark mode.** `next-themes` (the library the Radix docs recommend) sets a
`dark` class on `<html>`. Radix `Theme` follows it. A button in the navbar
opens a menu with Light, Dark and System. System is the default. Every color
in our own CSS is a Radix token, so it flips with the theme. Four things do not
flip by themselves and get their own rules: the markdown text, the editor, the
loading skeletons and the toasts.

**Not included.** Sorting cards by hand, search across groups, search for people,
a saved theme in the database (the browser keeps it).

## Interfaces

- `lib/issueQuery.ts`: `IssueListQuery` gets `q?: string` and
  `view: "list" | "board"`. New `issueWhere(groupId, { status, q })`.
- `lib/overview.ts`: `countIssues(groupId, q?)`.
- `lib/board.ts`: `BOARD_LIMIT`, `BoardIssue`, `BoardColumn`,
  `compareBoardIssues`, `moveIssue(columns, issueId, to)`,
  `getBoard(groupId, actor, q?)`.
- No change to the database. No change to the API.

## Tasks

1. Search in the query and the data, tests first.
2. Search box, view switch and empty states on the group page.
3. Board data and the pure move function, tests first.
4. Board page with drag and drop.
5. Dark mode: provider, tokens, toggle, a guard test.
6. Dark mode: markdown, editor, skeleton, toast.
7. Check in a browser, light and dark, at 375, 768 and 1280 px, with the keyboard.
   Then one review of the whole branch.

## Easy to get wrong

- A search with no result must not say "No issues yet", and must keep the tiles
  and a way to clear the search.
- `%` or `_` in a search must not match everything.
- A card the person may not edit must not be draggable.
- A failed save must put the card back.
- A column with more cards than the limit must show the true total.
- Third-party widgets stay light in dark mode: editor, markdown, skeleton, toast.
