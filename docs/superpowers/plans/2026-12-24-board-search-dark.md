# Board, search and dark mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add search, a drag and drop board and dark mode to the group page and the app.

**Architecture:** Search and the board are server-rendered from the URL (`q`, `view`). Pure logic (query parsing, `issueWhere`, `moveIssue`) lives in `lib/` and has tests. The board is one client component that moves cards with `useOptimistic` and the existing `PATCH /api/issue/[id]`. Dark mode is `next-themes` plus Radix tokens.

**Tech Stack:** Next 16, React 19, Prisma 5, Radix Themes 3.3, Tailwind 3.3, vitest, `@hello-pangea/dnd@^18`, `next-themes@^0.4`.

**Spec:** `docs/superpowers/specs/2026-12-24-board-search-dark-design.md`

## Global Constraints

- No schema change and no migration. No new API route.
- Tailwind is 3.3: `max-w-32` and `min-w-1` produce no CSS. Use `max-w-[8rem]`.
- Colors come from Radix tokens (`var(--gray-6)`, `var(--color-panel-solid)`), never hex or `bg-white`, except `EmailTemplate.tsx`.
- Status and priority are never shown by color alone: icon and text always.
- `lib/labels.ts` and `lib/issueQuery.ts` are imported by the browser: type imports from Prisma only, no `prisma/client`, no `next-auth`.
- Long titles and names without spaces must not widen the page: `[overflow-wrap:anywhere]`.
- Postgres sorts enums in declaration order, so `priority: "asc"` puts HIGH first.
- Tests need the database: run `npm run db:up` once. Commands: `npm test`, `npm run lint`, `npm run typecheck`.
- Commit messages: lowercase conventional prefix (`feat:`, `fix:`, `chore:`), and the attribution trailer the session gives.

## Review Focus

- `%`, `_` or `\` in a search matches only those letters, never everything. (Task 1)
- A search of only spaces, or of more than 100 letters, is ignored or cut. (Task 1)
- A column with more than `BOARD_LIMIT` issues shows the true total. (Task 3)
- A card the person cannot edit is not draggable. (Task 3 sets `canMove`; Task 4 uses it)
- A search with no result says "No issues match", keeps the tiles, and does not say "No issues yet". (Task 2)
- Markdown, editor, skeleton and toast stay readable in dark mode. (Task 6)

---

### Task 1: Search in the query and the data

**Files:**
- Modify: `lib/issueQuery.ts`, `lib/overview.ts:29-38`
- Modify: `test/issueQuery.test.ts` (the `defaults` object gets `q: undefined, view: "list"`)
- Create: `test/search.test.ts` (follow the setup of `test/overview.test.ts`)

**Interfaces:**
- Produces: `IssueListQuery` with `q?: string` and `view: "list" | "board"`.
- Produces: `issueWhere(groupId: number, filter: { status?: Status; q?: string }): Prisma.IssueWhereInput`.
- Produces: `countIssues(groupId: number, q?: string): Promise<StatusCounts>`.

- [ ] **Step 1: Write the failing tests**

In `test/issueQuery.test.ts`:
- `parseIssueQuery({ q: "  login  " }).q` is `"login"`.
- `parseIssueQuery({ q: "   " }).q` is `undefined`. `{ q: ["a", "b"] }` gives `undefined`.
- `parseIssueQuery({ q: "x".repeat(150) }).q` has length 100.
- `parseIssueQuery({ view: "board" }).view` is `"board"`; any other value gives `"list"`.
- `issueQueryString(defaults, { q: "bug" })` is `"?q=bug"`. `{ view: "board" }` gives `"?view=board"`. `q` is URL-encoded (`"a b&c"` gives `"?q=a+b%26c"`).

In `test/search.test.ts` (database): one group with issues titled `"Login broken"`, `"100% done"`, `"a_b"`, `"ab"`, and one issue whose description is `"Crash on LOGIN"`; one issue in another group titled `"Login elsewhere"`. Assertions on `prisma.issue.findMany({ where: issueWhere(group.id, { q }) })`:
- `q: "login"` returns the title match and the description match (case ignored), not the other group's issue.
- `q: "%"` returns only `"100% done"`. `q: "_"` returns only `"a_b"`.
- `q: "a\\"` returns nothing and does not throw.
- `issueWhere(group.id, { status: "OPEN", q: "login" })` also filters by status.
- `countIssues(group.id, "login")` counts only matches, per status. `countIssues(group.id)` counts all.

- [ ] **Step 2: Run the tests and see them fail**

Run: `npm test -- issueQuery search`
Expected: FAIL (`issueWhere` is not exported, `q` is missing).

- [ ] **Step 3: Implement**

In `lib/issueQuery.ts`: add `q` and `view` to `IssueListQuery`, `DEFAULTS`, `parseIssueQuery` (trim, cut to 100, empty to `undefined`) and `issueQueryString` (`q` when set, `view=board` when not the default). Add `issueWhere`: `{ groupId, status, OR: [title, description] }` with `contains` and `mode: "insensitive"`, and no `OR` when `q` is empty. Run the `%` and `_` tests. If Prisma treats them as wildcards, add a small `escapeLike(q)` that puts `\` before `\`, `%` and `_`, and use it in `issueWhere`.

In `lib/overview.ts`: `countIssues` takes `q` and uses `issueWhere(groupId, { q })`.

- [ ] **Step 4: Run all tests**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib test
git commit -m "feat: search issues by title and description"
```

### Task 2: Search box, view switch and empty states

**Files:**
- Create: `app/dashboard/groups/[groupId]/issues/_components/SearchBox.tsx`
- Create: `app/dashboard/groups/[groupId]/issues/_components/ViewSwitch.tsx`
- Modify: `app/dashboard/groups/[groupId]/issues/page.tsx`

**Interfaces:**
- Consumes: `IssueListQuery`, `issueQueryString`, `issueWhere`, `countIssues(groupId, q)`.
- Produces: `SearchBox({ query, action }: { query: IssueListQuery; action: string })` and `ViewSwitch({ query }: { query: IssueListQuery })`. Both are server components.

- [ ] **Step 1: Implement `SearchBox`**

A `next/form` `<Form action={action}>` with `role="search"`. One `TextField.Root` named `q`, `defaultValue={query.q}`, `aria-label="Search issues"`, `maxLength={100}`. Hidden inputs keep `status`, `orderBy`, `dir` and `view` when they are not the defaults. The form does not send `page`. When `query.q` is set, show a "Clear" link built with `issueQueryString(query, { q: undefined, page: 1 }) || "?"`.

- [ ] **Step 2: Implement `ViewSwitch`**

Two links, "List" and "Board", with `aria-current="page"` on the active one. Each link is `issueQueryString(query, { view, status: undefined, page: 1 }) || "?"`. Style like `StatusTiles` (panel, active ring).

- [ ] **Step 3: Change the page**

In `page.tsx`: call `countIssues(group.id, query.q)` for the tiles and the page count. When `query.q` is set, call `countIssues(group.id)` too, and show "No issues yet" only when that total is 0. When the search has no result, show the `EmptyState` with the text "No issues match this search" and the action "Clear search", and keep the tiles. Put `SearchBox` and `ViewSwitch` in one row above the tiles. Use `issueWhere(group.id, { status: requested.status, q: requested.q })` in the list query. Task 4 adds the board branch.

- [ ] **Step 4: Check by hand**

Run: `npm run typecheck && npm run lint`
Expected: no errors.
Start `npm run dev`, sign in with `npm run db:login`, open a group. Search "login": the table, the tiles and the URL change. Search "zzz": "No issues match this search", tiles still visible. Search `%`: no crash. Press Back: the previous search returns.

- [ ] **Step 5: Commit**

```bash
git add app
git commit -m "feat: search box and list or board switch on the group page"
```

### Task 3: Board data and the move function

**Files:**
- Create: `lib/board.ts`
- Create: `test/board.test.ts`

**Interfaces:**
- Consumes: `issueWhere`, `countIssues`, `canEditIssue`, `Actor`.
- Produces:
  - `BOARD_LIMIT = 30`
  - `BoardIssue = { id: number; title: string; status: Status; priority: Priority; canMove: boolean; assignee: { name: string | null; email: string | null; image: string | null } | null }`
  - `BoardColumn = { status: Status; issues: BoardIssue[]; total: number }`
  - `compareBoardIssues(a: BoardIssue, b: BoardIssue): number` (High first, then higher `id` first)
  - `moveIssue(columns: BoardColumn[], issueId: number, to: Status): BoardColumn[]`
  - `getBoard(groupId: number, actor: Actor, q?: string): Promise<BoardColumn[]>` (one column per status, in `STATUSES` order)

- [ ] **Step 1: Write the failing tests**

`moveIssue` (pure, no database):
- A card moves to the target column, sits in `compareBoardIssues` order, and its `status` field changes.
- `total` of the source drops by 1 and `total` of the target rises by 1.
- Moving to the same column, or an unknown id, returns the same array (`toBe`).
- The input is not changed.

`getBoard` (database, with a group that has an owner and one member):
- Returns three columns in `STATUSES` order, each issue in the column of its status.
- Order inside a column: HIGH before MEDIUM before LOW, then newer first.
- With `BOARD_LIMIT + 1` open issues: `issues.length` is `BOARD_LIMIT` and `total` is `BOARD_LIMIT + 1`.
- `canMove` is true for the owner on every issue, true for a member on the issue they wrote or hold, false on the others.
- `q` limits both the cards and the totals.
- Issues of another group never appear.

- [ ] **Step 2: Run the tests and see them fail**

Run: `npm test -- board`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement `lib/board.ts`**

`getBoard` reads `countIssues(groupId, q)` for the totals and one `findMany` per status with `take: BOARD_LIMIT` and `orderBy: [{ priority: "asc" }, { id: "desc" }]`. It sets `canMove` with `canEditIssue(actor, issue)`. `moveIssue` and `compareBoardIssues` use no server imports (the browser uses them).

- [ ] **Step 4: Run all tests**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib test
git commit -m "feat: load the issues of a group as board columns"
```

### Task 4: Board page with drag and drop

**Files:**
- Modify: `package.json`, `package-lock.json` (`npm install @hello-pangea/dnd@^18`)
- Create: `app/dashboard/groups/[groupId]/issues/_components/Board.tsx` (`"use client"`)
- Modify: `app/dashboard/groups/[groupId]/issues/page.tsx`

**Interfaces:**
- Consumes: `BoardColumn`, `BoardIssue`, `moveIssue`, `BOARD_LIMIT`, `getBoard`, `IssueListQuery`.
- Produces: `Board({ columns, query }: { columns: BoardColumn[]; query: IssueListQuery })`.

- [ ] **Step 1: Install and check peers**

Run: `npm install @hello-pangea/dnd@^18`
Expected: no peer dependency error with React 19.

- [ ] **Step 2: Implement `Board`**

- `const [shown, move] = useOptimistic(columns, (state, m: { issueId: number; to: Status }) => moveIssue(state, m.issueId, m.to))` and `useTransition`, the same way as `app/issues/[id]/AssignSelect.tsx`.
- `DragDropContext onDragEnd`: return when `destination` is null or its `droppableId` equals `source.droppableId`. Otherwise, in the transition: call `move`, `await axios.patch(`/api/issue/${id}`, { status })`, then `router.refresh()`. On error call `toast.error(apiErrorMessage(error))`. The optimistic state then goes back to the server data.
- One `Droppable` per column (`droppableId` = status). One `Draggable` per card (`draggableId` = `String(issue.id)`), with `isDragDisabled={!issue.canMove || isPending}`.
- Column header: `StatusIcon`, `STATUS_LABELS`, the `total`. A column with an empty list keeps a minimum height so it accepts a drop, and says "No issues".
- Card: a link to `/issues/${id}` with `[overflow-wrap:anywhere]`, `PriorityLabel`, and `UserAvatar` with the name, or "Unassigned".
- When `total > issues.length`, a footer "Showing {issues.length} of {total}" with a link to the list: `issueQueryString(query, { view: "list", status, page: 1 })`.
- Layout: `grid gap-4 md:grid-cols-3`, so the columns stack on phones.

- [ ] **Step 3: Change the page**

When `query.view === "board"`, load `getBoard(group.id, actor, query.q)` and render `Board` instead of the tiles, the table and the pagination. `actor` comes from `requireMembership`. If the whole board has no cards and `query.q` is set, show the "No issues match this search" state. If the group has no issues at all, show "No issues yet" as before.

- [ ] **Step 4: Check by hand**

Run: `npm run typecheck && npm run lint && npm test`
Expected: no errors, tests pass.
In the browser, as the owner: drag a card to another column. It moves at once, the toast does not show an error, and after a reload it stays. Drag with the keyboard (Tab to a card, Space, arrow keys, Space). As a member who is not author or assignee, the card does not drag. Stop the dev server's database or sign out in another tab, drag a card: the card returns and a toast shows the error. Open the page in two tabs: a move in one tab shows in the other.

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json app
git commit -m "feat: board view with drag and drop between statuses"
```

### Task 5: Dark mode, provider and toggle

**Files:**
- Modify: `package.json`, `package-lock.json` (`npm install next-themes@^0.4`)
- Modify: `app/layout.tsx`, `app/globals.css`, `app/NavBar.tsx`, `tailwind.config.ts`
- Create: `app/ThemeToggle.tsx`
- Create: `test/darkMode.test.ts`

**Interfaces:**
- Produces: `ThemeToggle` (client component, no props).

- [ ] **Step 1: Write the failing test**

`test/darkMode.test.ts` reads every `.tsx` and `.css` file under `app/` with `node:fs` and asserts that none contains `bg-white`, `text-black` or `bg-black`, except `app/_components/EmailTemplate.tsx`. The failure message names the file.

- [ ] **Step 2: Run it and see it fail**

Run: `npm test -- darkMode`
Expected: FAIL, naming `app/NavBar.tsx` and `app/globals.css`.

- [ ] **Step 3: Implement**

- `npm install next-themes@^0.4`.
- `tailwind.config.ts`: `darkMode: "class"`.
- `app/layout.tsx`: wrap the `Theme` in `<ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>` and set `appearance="inherit"` on `Theme`. Keep `suppressHydrationWarning` on `<html>`. If the provider cannot be used from the server layout, put it in `app/ThemeProvider.tsx` with `"use client"`.
- `app/globals.css` (`.panel`) and `app/NavBar.tsx`: replace `bg-white` with `bg-[--color-panel-solid]`.
- `app/ThemeToggle.tsx`: an `IconButton` (`variant="ghost"`, `aria-label="Theme"`) that opens a `DropdownMenu` with a `RadioGroup` of Light, Dark and System, bound to `useTheme()`. Show `SunIcon` with class `dark:hidden` and `MoonIcon` with class `hidden dark:block`, so the server and the browser render the same HTML. Put it in the navbar before `NotificationMenu`.

- [ ] **Step 4: Run tests and check by hand**

Run: `npm test && npm run typecheck && npm run lint`
Expected: PASS.
In the browser: choose Dark, the page, panels and navbar turn dark. Reload: no white flash and no hydration warning in the console. Choose System and change the system theme: the page follows.

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json app tailwind.config.ts test
git commit -m "feat: dark mode with a theme menu in the navbar"
```

### Task 6: Dark mode for markdown, editor, skeleton and toast

**Files:**
- Modify: `app/issues/[id]/IssueDetails.tsx:16`, `app/issues/[id]/_activity/CommentCard.tsx:131` (add `dark:prose-invert`)
- Modify: `app/_components/Skeleton.tsx` (pass `baseColor="var(--gray-4)"` and `highlightColor="var(--gray-5)"`)
- Modify: `app/NavBar.tsx` (`Toaster` gets `toastOptions.style` with `background: "var(--color-panel-solid)"`, `color: "var(--gray-12)"`, `border: "1px solid var(--gray-6)"`)
- Modify: `app/globals.css` (EasyMDE rules under `.dark`)

- [ ] **Step 1: Prose, skeleton and toast**

Make the changes above. Do not use hex colors.

- [ ] **Step 2: Editor**

In `app/globals.css` add rules for `.dark .EasyMDEContainer`: the `.CodeMirror` background (`var(--color-surface)`), text (`var(--gray-12)`), border (`var(--gray-7)`), `.CodeMirror-cursor` color, `.editor-toolbar` border and button color, `.editor-toolbar button:hover` and `.active` background (`var(--gray-4)`), `.editor-preview` and `.editor-preview-side` background and text. Selected text stays visible.

- [ ] **Step 3: Check by hand**

Run: `npm test && npm run lint`
Expected: PASS (the guard test from Task 5 still passes).
In dark mode, open an issue with markdown (heading, list, code, link, quote), the edit page, a loading page (throttle the network), and trigger a toast. Read each one. Repeat in light mode: nothing changed.

- [ ] **Step 4: Commit**

```bash
git add app
git commit -m "fix: keep markdown, editor, skeleton and toast readable in dark mode"
```

### Task 7: Check in a browser, then review

- [ ] **Step 1: Run every check**

Run: `npm run lint && npm run typecheck && npm test && npm run build`
Expected: all pass.

- [ ] **Step 2: Walk through the app**

Use `npm run dev`. Check the group page (list, board, search) and the overview, issue and members pages at 375, 768 and 1280 px, in light and in dark. Check with the keyboard only: search, view switch, theme menu, drag with Space and arrows. Check with an empty group, a group with 31 or more open issues, a title of 200 letters with no spaces, and a live change from a second tab. Fix what you find, with one commit per fix.

- [ ] **Step 3: Review the whole branch**

Run `/code-review high` on the branch. Fix the findings that are real bugs.

- [ ] **Step 4: Update the notes**

Change `docs/superpowers/specs/2026-12-24-board-search-dark-design.md` from "Draft" to "Approved" with the date. Do not push: pushing `main` deploys to Vercel at once. This change has no migration, so the push is safe once the user approves.
