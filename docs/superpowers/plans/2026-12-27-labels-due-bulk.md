# Labels, Due Dates, Advanced Filters & Bulk Actions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add per-group colored Labels (inline Trello/Linear-style management by any group member), calendar-only Due Dates with overdue/due-soon badges and Activity history, unified URL-driven Advanced Filters across List & Board, and deadlock-safe transactional Bulk Actions on List view, complete with demo seed data and automated tests.

**Architecture:** One Prisma migration adds `Label`, `IssueLabel`, `Issue.dueDate` (`@db.Date`), and `IssueField.DUE_DATE`. Browser-safe pure modules (`lib/issueLabelsConstants.ts`, `lib/dueDate.ts`, `lib/bulkConstants.ts`) hold all limits, Radix color tokens, and UTC date helpers with zero Prisma runtime imports. A single extended `issueWhere` in `lib/issueQuery.ts` powers `GroupIssuesPage`, `countIssues`, and `getBoard`, while `POST /api/groups/[groupId]/issues/bulk` executes atomic, lock-ordered bulk mutations enforcing existing per-issue RBAC and R2 cleanup.

**Tech Stack:** Next.js 16 (App Router), React 19, Radix Themes 3.3, Tailwind CSS 3.3, Prisma 5, PostgreSQL, TanStack Query 5, Zod 3, Vitest 5, Playwright.

**Spec:** [2026-12-27-labels-due-bulk-design.md](../specs/2026-12-27-labels-due-bulk-design.md)

## Global Constraints

- Cut a clean branch `feat/labels-due-bulk` from `main` before creating the migration or modifying product code.
- Never run migrations against `.env` (production Neon). Target local Postgres (`127.0.0.1:5433`) via `--env-file=.env.development.local` / `.env.test.local`.
- Keep existing Issue RBAC unchanged in `lib/permissions.ts` (`canEditIssue`, `canAssignIssue`, `canDeleteIssue`); add pure `canManageLabels` returning `true` for any group member.
- `lib/permissions.ts` stays pure (no DB/IO); `lib/access.ts` remains the sole auth/membership gate (`404` for outsiders).
- Place all constants, limits, and palettes in dedicated `lib/*Constants.ts` / `lib/dueDate.ts` modules — never hardcode inline in components or routes.
- Browser-imported `lib/*` modules must never import `@prisma/client` runtime values or `@/prisma/client` (types only).
- `lib/demoSeed.ts` must use relative imports only (no `@/` path aliases) so `tsx scripts/seed.mts` runs cleanly.
- Socket.IO `signal()` carries IDs only (`groupId`, optional `issueId`, optional `notify`); `app/_realtime/LiveRefresh.tsx` must also revalidate `["labels", groupId]`.
- Web Push stays strictly limited to `ASSIGNEE`, `STATUS`, and `COMMENT` (never push for `DUE_DATE` or label changes).
- Dark mode guard (`test/darkMode.test.ts`): no `bg-white`, `bg-black`, or `text-black`; every Tailwind `border`/`divide` utility must include a Radix color token (`border-[--gray-6]`, etc.).
- Commit messages use lowercase conventional prefixes (`feat:`, `fix:`, `chore:`, `test:`).

## Review Focus

1. **Case-insensitive label duplicates & cap race:** `"Bug"` and `"bug"` in the same group must conflict (`409`), and concurrent creates must not exceed `MAX_LABELS_PER_GROUP = 25`. [Task 2: serialize under `Group FOR UPDATE` lock + case-insensitive duplicate test & cap test.]
2. **Impossible calendar dates & timezone drift on `dueDate`:** `"2026-02-30"` must be rejected (`400`), and `CLOSED` issues with a past `dueDate` must never show as `"overdue"` in badges or match `due=overdue` / `due=soon` filters. [Task 1 & Task 3 & Task 4: calendar validation test, closed-issue due state test, filter exclusion test.]
3. **Cross-group `labelIds` injection:** passing a `labelId` owned by another group to `POST /api/issue`, `PATCH /api/issue/[id]`, or bulk `addLabel` must fail (`400`) without leaking foreign labels. [Task 3 & Task 5: cross-group label rejection tests.]
4. **Partial RBAC & deadlock safety in bulk actions:** a member sending 1 own issue + 1 someone-else's issue (or assigning/deleting an assigned-only issue) must fail atomically (`403`) with zero rows modified; bulk delete must enqueue R2 attachments in `PendingStorageDelete` inside the same transaction. [Task 5: atomic mixed-permission rollback tests, bulk assign/delete RBAC tests, bulk delete R2 queue test.]
5. **Filter persistence & empty-state accuracy across List/Board:** searching or switching between List and Board must keep `priority`, `assignee`, `label`, and `due`; filtering to zero matches must never show `"No issues yet"` (must show `"No issues match these filters"` + Clear filters), and sorting by `dueDate` must keep undated issues at the bottom (`nulls: "last"`). [Task 4 & Task 7: query preservation tests, nulls-last sort test, E2E filter + empty-state verification.]

---

## File Structure

| File | Action | Responsibility |
| --- | --- | --- |
| `prisma/schema.prisma` | Modify | Add `Label`, `IssueLabel`, `Issue.dueDate` (`@db.Date`), `IssueField.DUE_DATE`, indexes & relations. |
| `prisma/migrations/<ts>_labels_due_date/migration.sql` | Create | SQL migration for labels and due dates. |
| `lib/issueLabelsConstants.ts` | Create | Browser-safe label palette (`LABEL_COLORS`), limits (`MAX_LABELS_PER_GROUP`, `MAX_LABELS_PER_ISSUE`, `MAX_LABEL_NAME_LENGTH`), `LabelDto`. |
| `lib/dueDate.ts` | Create | Browser-safe UTC calendar date helpers (`DUE_SOON_DAYS`, `DUE_FILTERS`, `parseIsoDate`, `toIsoDate`, `todayIsoUtc`, `getDueDateState`, `formatDueDate`). |
| `lib/bulkConstants.ts` | Create | Browser-safe bulk & filter constants (`MAX_BULK_ISSUES`, `ASSIGNEE_ME`). |
| `lib/permissions.ts` | Modify | Add pure `canManageLabels`. |
| `lib/labels.ts` | Modify | Add `DUE_DATE` branch in `changeText`. |
| `app/validationSchema.ts` | Modify | Add `createLabelSchema`, `updateLabelSchema`, `bulkIssueSchema`; extend `createIssueSchema`, `updateIssueSchema`, `patchIssueSchema` with `dueDate` and `labelIds`. |
| `app/api/groups/[groupId]/labels/route.ts` | Create | `GET` list group labels, `POST` create group label under group row lock. |
| `app/api/groups/[groupId]/labels/[labelId]/route.ts` | Create | `PATCH` rename/recolor label, `DELETE` label (cascades `IssueLabel`). |
| `app/_realtime/LiveRefresh.tsx` | Modify | Also revalidate `["labels", groupId]` on group signals. |
| `lib/issues.ts` | Modify | Support `dueDate` (`IssueChange.DUE_DATE`, no push/noti) and `labelIds` diffing in `updateIssue`; add `createIssue` helper (or extend `POST /api/issue` transactionally). |
| `app/api/issue/route.ts` | Modify | Accept validated `dueDate` and `labelIds` in a transaction on create. |
| `lib/issueQuery.ts` | Modify | Extend `IssueListQuery`, `parseIssueQuery`, `issueQueryString`, `hasActiveFilters`, `issueWhere` for `priority`, `assignee`, `label`, `due`, `orderBy: "dueDate"`. |
| `lib/overview.ts` | Modify | Accept `IssueFilter` (keeping `string` compatibility) in `countIssues`. |
| `lib/boardCards.ts` | Modify | Add `labels: LabelDto[]` and `dueDate: string | null` to `BoardIssue`. |
| `lib/board.ts` | Modify | Accept `IssueFilter` (keeping `string` compatibility) in `getBoard`; select & return `labels` and `dueDate`. |
| `lib/bulkIssues.ts` | Create | Transactional deadlock-safe bulk executor with per-issue RBAC, history, notifications, and R2 deletion queueing. |
| `app/api/groups/[groupId]/issues/bulk/route.ts` | Create | `POST` endpoint delegating to `bulkUpdateIssues`, firing `scheduleStorageDelete`, `signal`, and `sendPush`. |
| `app/_components/LabelBadge.tsx` | Create | Radix `<Badge>` pill for a `LabelDto`. |
| `app/_components/DueDateBadge.tsx` | Create | Status-aware due date badge (`overdue` red, `soon` amber, `upcoming`/`done` gray). |
| `app/_components/index.ts` | Modify | Export `LabelBadge` and `DueDateBadge`. |
| `app/issues/_components/LabelPicker.tsx` | Create | Popover label selector + inline group label CRUD (create/edit/delete with 10 Radix swatches). |
| `app/issues/[id]/DueDateSelect.tsx` | Create | Inline `<input type="date">` + Clear control for Issue Detail sidebar. |
| `app/issues/_components/IssueForm.tsx` | Modify | Add `Due date` and `Labels` controls for create & edit. |
| `app/issues/[id]/page.tsx` | Modify | Query issue labels, render `DueDateSelect` and `LabelPicker` in sidebar, pass due date/labels to `IssueDetails`. |
| `app/issues/[id]/IssueDetails.tsx` | Modify | Display issue `LabelBadge` pills and `DueDateBadge` in header row. |
| `app/issues/[id]/edit/page.tsx` | Modify | Query current issue label IDs and pass `initialLabelIds` to `IssueFormLoader`. |
| `lib/demoSeed.ts` | Modify | Seed 6 demo labels, attach labels to demo issues, set relative demo due dates (overdue, soon, upcoming, none). |
| `app/dashboard/groups/[groupId]/issues/_components/FilterBar.tsx` | Create | Priority, Assignee, Label, Due filter dropdowns + Clear filters link. |
| `app/dashboard/groups/[groupId]/issues/_components/BulkActionBar.tsx` | Create | Floating/inline bulk action toolbar with Status, Priority, Assignee, Label, Due date, Delete confirm, Clear selection. |
| `app/dashboard/groups/[groupId]/issues/_components/IssueTable.tsx` | Modify | Add checkbox selection column, `BulkActionBar`, `LabelBadge` pills, sortable `Due` column with `DueDateBadge`. |
| `app/dashboard/groups/[groupId]/issues/_components/Board.tsx` | Modify | Render `LabelBadge` pills and `DueDateBadge` on cards. |
| `app/dashboard/groups/[groupId]/issues/page.tsx` | Modify | Wire full `requested` filters into `countIssues`, `getBoard`, `issueWhere`, `orderBy` (`nulls: "last"` for `dueDate`), `FilterBar`, and `IssueTable`. |
| `test/dueDate.test.ts` | Create | Pure tests for `lib/dueDate.ts` and `lib/issueLabelsConstants.ts`. |
| `test/groupLabels.test.ts` | Create | API & DB tests for Group Labels CRUD, case-insensitive duplicates, cap, and cascade. |
| `test/bulkIssues.test.ts` | Create | API & DB tests for Bulk Actions, atomic RBAC, cross-group 404, label cap, history/push, R2 delete queue. |
| `e2e/labels-due-bulk.spec.ts` | Create | Playwright end-to-end tests covering inline label CRUD, due date badges, List/Board filtering, and bulk actions. |

---

### Task 1: Branch setup, Prisma schema & migration, constants, and pure helpers

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/<timestamp>_labels_due_date/migration.sql`
- Create: `lib/issueLabelsConstants.ts`
- Create: `lib/dueDate.ts`
- Create: `lib/bulkConstants.ts`
- Modify: `lib/permissions.ts`
- Modify: `lib/labels.ts`
- Modify: `test/helpers.ts`
- Create: `test/dueDate.test.ts`
- Modify: `test/permissions.test.ts`
- Modify: `test/labels.test.ts`

**Interfaces:**
- Produces in `lib/issueLabelsConstants.ts`:
  - `export const LABEL_COLORS = ["red", "orange", "amber", "green", "teal", "blue", "indigo", "purple", "pink", "gray"] as const`
  - `export type LabelColor = (typeof LABEL_COLORS)[number]`
  - `export const DEFAULT_LABEL_COLOR: LabelColor = "blue"`
  - `export const MAX_LABEL_NAME_LENGTH = 32`
  - `export const MAX_LABELS_PER_GROUP = 25`
  - `export const MAX_LABELS_PER_ISSUE = 10`
  - `export const MAX_VISIBLE_CARD_LABELS = 3`
  - `export type LabelDto = { id: number; name: string; color: LabelColor }`
  - `export function isLabelColor(value: string): value is LabelColor`
- Produces in `lib/dueDate.ts`:
  - `export const DUE_SOON_DAYS = 3`
  - `export const DUE_FILTERS = ["overdue", "soon", "none"] as const`
  - `export type DueFilter = (typeof DUE_FILTERS)[number]`
  - `export type DueDateState = "none" | "overdue" | "soon" | "upcoming" | "done"`
  - `export function parseIsoDate(value: string): Date | null`
  - `export function toIsoDate(date: Date | null | undefined): string | null`
  - `export function todayIsoUtc(now?: Date): string`
  - `export function addDaysIso(isoDate: string, days: number): string`
  - `export function getDueDateState(dueDate: string | null, status: Status, todayIso?: string): DueDateState`
  - `export function formatDueDate(dueDate: string, todayIso?: string): string`
- Produces in `lib/bulkConstants.ts`:
  - `export const MAX_BULK_ISSUES = 50`
  - `export const ASSIGNEE_ME = "me"`
- Produces in `lib/permissions.ts`:
  - `export function canManageLabels(actor: Actor): boolean`
- Produces in `lib/labels.ts`:
  - `changeText` handles `field: "DUE_DATE"` (`oldValue` / `newValue` are `"YYYY-MM-DD"` or `null`).

- [ ] **Step 1: Create branch `feat/labels-due-bulk` from `main` and ensure local Postgres is healthy**

Run: `git checkout -b feat/labels-due-bulk` and verify Docker container `issue-tracker-db-1` is listening on `127.0.0.1:5433`.

- [ ] **Step 2: Update `prisma/schema.prisma` and create local migration**

Add:
- `DUE_DATE` to `enum IssueField`.
- `dueDate DateTime? @db.Date`, `labels IssueLabel[]`, and `@@index([groupId, dueDate])` on `model Issue`.
- `labels Label[]` on `model Group`.
- `model Label` (`id`, `groupId`, `group` with `onDelete: Cascade`, `name @db.VarChar(32)`, `color @db.VarChar(20)`, `createdAt`, `issues IssueLabel[]`, `@@unique([groupId, name])`, `@@index([groupId])`).
- `model IssueLabel` (`issueId`, `issue` cascade, `labelId`, `label` cascade, `@@id([issueId, labelId])`, `@@index([labelId])`).

Run local migration against `.env.development.local` (NOT `.env`!) and deploy to `issue_tracker_test`:
- `node --env-file=.env.development.local node_modules/prisma/build/index.js migrate dev --name labels_due_date`
- `$env:DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:5433/issue_tracker_test"; $env:DIRECT_URL=$env:DATABASE_URL; node node_modules/prisma/build/index.js migrate deploy`
- Ensure `prisma/migrations/migration_lock.toml` has zero diff (`git checkout -- prisma/migrations/migration_lock.toml` if line endings changed).
- Note: `Group` deletion already cascades `Label` and `IssueLabel` in `test/helpers.ts` (`resetDb`), so confirm `resetDb` leaves 0 rows in `Label` and `IssueLabel`.

- [ ] **Step 3: Write failing unit tests for pure helpers and permissions**

Create `test/dueDate.test.ts` testing:
- `parseIsoDate("2026-12-30")` returns UTC midnight `2026-12-30T00:00:00.000Z`; rejects `"2026-02-30"`, `"2026-13-01"`, `"not-a-date"`, `"2026-12-30T10:00:00Z"`.
- `toIsoDate` round-trips UTC midnight dates and returns `null` for `null`/`undefined`.
- `addDaysIso("2026-12-30", 3)` returns `"2027-01-02"`.
- `getDueDateState` with `todayIso = "2026-12-27"`:
  - `null` -> `"none"`
  - `"2026-12-26"` + `"OPEN"` -> `"overdue"`, `"2026-12-26"` + `"CLOSED"` -> `"done"`
  - `"2026-12-27"` + `"OPEN"` -> `"soon"`, `"2026-12-30"` + `"IN_PROGRESS"` -> `"soon"`
  - `"2026-12-31"` + `"OPEN"` -> `"upcoming"`
- `formatDueDate` with `todayIso = "2026-12-27"`:
  - `"2026-12-27"` -> `"Today"`
  - `"2026-12-28"` -> `"Tomorrow"`
  - `"2026-12-25"` -> `"2d overdue"` (or for `CLOSED`, date formatted like `"Dec 25"` when using a date-only formatter or separate status param — specify `formatDueDate(dueDate, { status, todayIso })` so closed past dates show `"Dec 25"` instead of `"2d overdue"`!)
  - `"2027-01-05"` -> `"Jan 5, 2027"`
- `isLabelColor("red")` is `true`, `isLabelColor("#ff0000")` is `false`.

Update `test/permissions.test.ts`: test `canManageLabels` returns `true` for both `"OWNER"` and `"MEMBER"`.
Update `test/labels.test.ts`: test `changeText` for `field: "DUE_DATE"` with `null -> "2026-12-30"`, `"2026-12-30" -> "2027-01-05"`, and `"2026-12-30" -> null`.

- [ ] **Step 4: Run tests to verify they fail**

Run: `npx vitest run test/dueDate.test.ts test/permissions.test.ts test/labels.test.ts`
Expected: FAIL (missing modules/exports).

- [ ] **Step 5: Implement `lib/issueLabelsConstants.ts`, `lib/dueDate.ts`, `lib/bulkConstants.ts`, `lib/permissions.ts`, and `lib/labels.ts`**

- Implement the exact exports listed in **Interfaces** above. Keep all three new `lib/` modules free of Prisma runtime imports.
- In `lib/dueDate.ts`, make `formatDueDate(dueDate: string, { status, todayIso }: { status?: Status; todayIso?: string } = {}): string` format `overdue` relative (`"2d overdue"`) only when `status !== "CLOSED"`, `"Today"`/`"Tomorrow"` when open/in-progress, and concise month/day (`"Dec 30"` in same year, `"Jan 5, 2027"` in another year) otherwise; also export `formatCalendarDate(isoDate: string): string` (e.g. `"Dec 30, 2026"`) for `changeText` in `lib/labels.ts`.
- In `lib/labels.ts`, handle `case "DUE_DATE":` using `formatCalendarDate`:
  - `!newValue` -> `"removed the due date"`
  - `!oldValue` -> `` `set due date to ${formatCalendarDate(newValue)}` ``
  - both -> `` `changed due date from ${formatCalendarDate(oldValue)} to ${formatCalendarDate(newValue)}` ``

- [ ] **Step 6: Run tests, typecheck, and lint**

Run: `npx vitest run test/dueDate.test.ts test/permissions.test.ts test/labels.test.ts && npm run typecheck && npm run lint`
Expected: PASS, 0 errors.

- [ ] **Step 7: Commit**

```bash
git add docs/superpowers/specs/2026-12-27-labels-due-bulk-design.md docs/superpowers/plans/2026-12-27-labels-due-bulk.md prisma/schema.prisma prisma/migrations lib/issueLabelsConstants.ts lib/dueDate.ts lib/bulkConstants.ts lib/permissions.ts lib/labels.ts test/dueDate.test.ts test/permissions.test.ts test/labels.test.ts
git commit -m "feat: add label and due date schema, constants, and pure helpers"
```

---

### Task 2: Group Labels CRUD API & realtime label cache invalidation

**Files:**
- Modify: `app/validationSchema.ts`
- Create: `app/api/groups/[groupId]/labels/route.ts`
- Create: `app/api/groups/[groupId]/labels/[labelId]/route.ts`
- Modify: `app/_realtime/LiveRefresh.tsx`
- Create: `test/groupLabels.test.ts`

**Interfaces:**
- Consumes: `lib/issueLabelsConstants.ts`, `lib/permissions.ts` (`canManageLabels`), `lib/access.ts` (`apiRoute`, `requireMembership`, `parseId`, `AccessError`), `lib/realtime.ts` (`signal`).
- Produces:
  - `createLabelSchema` and `updateLabelSchema` in `app/validationSchema.ts`.
  - `GET /api/groups/[groupId]/labels` -> `200 { labels: LabelDto[] }` ordered by `name ASC`.
  - `POST /api/groups/[groupId]/labels` -> `201 { label: LabelDto }` (`400` on invalid/cap, `409` on case-insensitive duplicate).
  - `PATCH /api/groups/[groupId]/labels/[labelId]` -> `200 { label: LabelDto }` (`400` on empty body/invalid, `404` on missing/foreign, `409` on duplicate).
  - `DELETE /api/groups/[groupId]/labels/[labelId]` -> `200 {}` (`404` on missing/foreign; cascades `IssueLabel`).
  - `LiveRefresh.tsx` revalidates `["labels", groupId]` alongside `["members", groupId]`.

- [ ] **Step 1: Write failing API tests in `test/groupLabels.test.ts`**

Test:
- Outsider gets `404` on `GET`, `POST`, `PATCH`, `DELETE`; unauthenticated gets `401`.
- Member (and Owner) can `POST` a label (`201`), list labels sorted by `name ASC`, `PATCH` name/color (`200`), and `DELETE` (`200`, cascading `IssueLabel` rows).
- Case-insensitive duplicate (`"Bug"` then `"bug"`) returns `409` on both `POST` and `PATCH` rename; updating a label's color while keeping its own name succeeds (`200`).
- Rejects invalid color (`"#ff0000"` -> `400`), empty/oversized name (>32 chars -> `400`), NUL char (`400`), empty `PATCH` body (`400`).
- Creating the 26th label in a group fails with `400` (`MAX_LABELS_PER_GROUP = 25`).
- `PATCH` / `DELETE` targeting a label from another group returns `404`.
- `POST` / `PATCH` / `DELETE` emit `signal({ groupId })` via `after()`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/groupLabels.test.ts`
Expected: FAIL (route modules do not exist).

- [ ] **Step 3: Add schemas, implement routes, and update `LiveRefresh.tsx`**

- In `app/validationSchema.ts`: add `createLabelSchema` (`name`: trimmed `1..MAX_LABEL_NAME_LENGTH`, no NUL; `color`: `z.enum(LABEL_COLORS)`) and `updateLabelSchema` (`createLabelSchema.partial().refine(v => v.name !== undefined || v.color !== undefined, "Nothing to update")`).
- In `app/api/groups/[groupId]/labels/route.ts`:
  - `GET`: `requireMembership`, query `prisma.label.findMany({ where: { groupId: group.id }, orderBy: [{ name: "asc" }, { id: "asc" }], select: { id: true, name: true, color: true } })`.
  - `POST`: `requireMembership`, check `canManageLabels(actor)`, parse body, run `$transaction` locking `SELECT "id" FROM "Group" WHERE "id" = ${group.id} FOR UPDATE`, enforce `count < MAX_LABELS_PER_GROUP` (`400`) and case-insensitive uniqueness (`409`), create label, fire `signal({ groupId: group.id })`, return `201`. Catch Prisma `P2002` -> `409`.
- In `app/api/groups/[groupId]/labels/[labelId]/route.ts`:
  - Parse `labelId` with `parseId`; invalid -> `404`.
  - `PATCH`: lock `Group`, verify label exists with `{ id, groupId: group.id }` (`404`), if `name` changed check case-insensitive duplicate excluding `id` (`409`), update, fire `signal({ groupId: group.id })`.
  - `DELETE`: `deleteMany({ where: { id, groupId: group.id } })`; `count === 0` -> `404`; fire `signal({ groupId: group.id })`.
- In `app/_realtime/LiveRefresh.tsx`: add `if (groupId) reread(queryClient, ["labels", groupId]);` right after `reread(queryClient, ["members", groupId])`.

- [ ] **Step 4: Run tests, typecheck, and lint**

Run: `npx vitest run test/groupLabels.test.ts && npm run typecheck && npm run lint`
Expected: PASS, 0 errors.

- [ ] **Step 5: Commit**

```bash
git add app/validationSchema.ts "app/api/groups/[groupId]/labels" app/_realtime/LiveRefresh.tsx test/groupLabels.test.ts
git commit -m "feat: add group labels CRUD API and realtime cache invalidation"
```

---

### Task 3: Due dates & labels on single-issue create and patch

**Files:**
- Modify: `app/validationSchema.ts`
- Modify: `lib/issues.ts`
- Modify: `app/api/issue/route.ts`
- Modify: `app/api/issue/[id]/route.ts`
- Modify: `test/issues.test.ts`
- Modify: `test/push.test.ts`

**Interfaces:**
- Consumes: `lib/dueDate.ts` (`parseIsoDate`, `toIsoDate`), `lib/issueLabelsConstants.ts` (`MAX_LABELS_PER_ISSUE`).
- Produces:
  - `isoDateSchema` (validates `"YYYY-MM-DD"` + real calendar date via `parseIsoDate`) and `labelIdsSchema` (unique positive int array max `MAX_LABELS_PER_ISSUE`) in `app/validationSchema.ts`.
  - `createIssueSchema`, `updateIssueSchema`, `patchIssueSchema` accept optional `dueDate?: string | null` and `labelIds?: number[]`.
  - `updateIssue` in `lib/issues.ts` returns `{ issue, changes, recipients, labelsChanged: boolean }` and persists `dueDate` (recording `IssueChange` with `field: "DUE_DATE"`, no notifications) and `labelIds` (diffing `IssueLabel`, no `IssueChange`/notifications).

- [ ] **Step 1: Write failing tests in `test/issues.test.ts` and `test/push.test.ts`**

In `test/issues.test.ts`:
- `POST /api/issue` creates an issue with valid `dueDate: "2026-12-30"` and `labelIds` belonging to the group; rejects impossible date `"2026-02-30"` (`400`), rejects foreign-group `labelIds` (`400`), rejects > `MAX_LABELS_PER_ISSUE` (`400`).
- `PATCH /api/issue/[id]`:
  - Owner/author/assignee can set, change, and clear (`null`) `dueDate`; each real change writes an `IssueChange` row with `field: "DUE_DATE"` and ISO date strings (`"2026-12-30"` / `null`), while saving the same `dueDate` writes no history row; no `Notification` rows are created.
  - Owner/author/assignee can update `labelIds` (add, replace, clear `[]`); foreign-group `labelIds` returns `400`; non-editing member gets `403`; updating labels writes no `IssueChange` or `Notification` rows, and still emits `signal({ groupId, issueId })`.

In `test/push.test.ts`:
- Verify `PATCH /api/issue/[id]` changing only `dueDate` or `labelIds` does NOT invoke `sendNotification`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run test/issues.test.ts test/push.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement validation, `POST /api/issue`, and `updateIssue`**

- In `app/validationSchema.ts`:
  - Add `dueDateField = z.string().refine((v) => parseIsoDate(v) !== null, "Invalid due date").nullable().optional()`.
  - Add `labelIdsField = z.array(z.number().int().positive().max(MAX_ID)).max(MAX_LABELS_PER_ISSUE).optional()`.
  - Extend `createIssueSchema`, `updateIssueSchema`, and `patchIssueSchema` with `dueDate: dueDateField` and `labelIds: labelIdsField`.
- In `app/api/issue/route.ts`:
  - Extract `dueDate` and `labelIds` (deduplicated). Inside `prisma.$transaction`, if `labelIds.length > 0`, verify `tx.label.count({ where: { groupId: group.id, id: { in: uniqueLabelIds } } }) === uniqueLabelIds.length` (`400` `"Invalid label"` otherwise), then create the issue with `dueDate: dueDate ? parseIsoDate(dueDate) : null` and nested `labels: { create: uniqueLabelIds.map((labelId) => ({ labelId })) }`.
- In `lib/issues.ts`:
  - Add `dueDate: "DUE_DATE"` to `HISTORY_FIELDS` (handling scalar `dueDate` comparison via `toIsoDate(issue.dueDate) !== nextIso` so equal dates are no-ops, writing `oldValue: toIsoDate(issue.dueDate)` and `newValue: nextIso` in `IssueChange`, and skipping `notifyInvolved` for `DUE_DATE`).
  - Handle `labelIds` separately inside the same `lockIssue` transaction under `canEditIssue(actor, issue)`: deduplicate, verify all IDs belong to `issue.groupId` (`400`), diff against current `tx.issueLabel.findMany({ where: { issueId } })`, delete removed and `createMany` added, and set `labelsChanged = toAdd.length > 0 || toRemove.length > 0`.
- In `app/api/issue/[id]/route.ts`:
  - Fire `signal(...)` when `updated.changes.length > 0 || updated.labelsChanged` (and only `sendPush` when `pushEvents.length > 0`).

- [ ] **Step 4: Run tests, typecheck, and lint**

Run: `npx vitest run test/issues.test.ts test/push.test.ts test/history.test.ts && npm run typecheck && npm run lint`
Expected: PASS, 0 errors.

- [ ] **Step 5: Commit**

```bash
git add app/validationSchema.ts lib/issues.ts app/api/issue/route.ts "app/api/issue/[id]/route.ts" test/issues.test.ts test/push.test.ts
git commit -m "feat: support dueDate and labelIds on issue create and update"
```

---

### Task 4: Unified advanced filters, due-date sorting, and board/overview integration

**Files:**
- Modify: `lib/issueQuery.ts`
- Modify: `lib/overview.ts`
- Modify: `lib/boardCards.ts`
- Modify: `lib/board.ts`
- Modify: `test/issueQuery.test.ts`
- Modify: `test/search.test.ts`
- Modify: `test/board.test.ts`

**Interfaces:**
- Consumes: `lib/dueDate.ts` (`DUE_FILTERS`, `DUE_SOON_DAYS`, `DueFilter`, `addDaysIso`, `parseIsoDate`, `todayIsoUtc`, `toIsoDate`), `lib/bulkConstants.ts` (`ASSIGNEE_ME`), `lib/issueLabelsConstants.ts` (`LabelDto`, `LabelColor`), `lib/labels.ts` (`PRIORITIES`, `STATUSES`, `UNASSIGNED_VALUE`).
- Produces:
  - In `lib/issueQuery.ts`:
    - `export type SortField = "title" | "priority" | "status" | "dueDate" | "createdAt"`
    - `export type IssueFilter = { status?: Status; priority?: Priority; assignee?: string; label?: number; due?: DueFilter; q?: string }`
    - `export type IssueListQuery = IssueFilter & { orderBy: SortField; dir: "asc" | "desc"; page: number; view: "list" | "board" }`
    - `export function hasActiveFilters(query: IssueFilter): boolean` (true when any of `q`, `priority`, `assignee`, `label`, `due` is set)
    - `export function issueWhere(groupId: number, filter: IssueFilter, ctx?: { currentUserId?: string; now?: Date }): Prisma.IssueWhereInput`
    - `export function issueOrderBy(orderBy: SortField, dir: "asc" | "desc"): Prisma.IssueOrderByWithRelationInput[]` (uses `{ dueDate: { sort: dir, nulls: "last" } }` when `orderBy === "dueDate"`!)
  - In `lib/overview.ts`:
    - `export async function countIssues(groupId: number, filter?: string | Omit<IssueFilter, "status">, ctx?: { currentUserId?: string; now?: Date }): Promise<StatusCounts>`
  - In `lib/boardCards.ts`:
    - `BoardIssue` adds `dueDate: string | null` and `labels: LabelDto[]`.
  - In `lib/board.ts`:
    - `export async function getBoard(groupId: number, actor: Actor, filter?: string | Omit<IssueFilter, "status">, now?: Date): Promise<BoardColumn[]>` (uses `actor.userId` for `assignee="me"`).

- [ ] **Step 1: Write failing tests in `test/issueQuery.test.ts`, `test/search.test.ts`, and `test/board.test.ts`**

- `test/issueQuery.test.ts`:
  - `parseIssueQuery` parses `priority`, `assignee` (`"me"`, `"unassigned"`, user id; strips/rejects NUL/empty), `label` (positive int via `parseId`), `due` (`"overdue"`, `"soon"`, `"none"`), `orderBy: "dueDate"`; ignores unrecognized values.
  - `issueQueryString` round-trips and clears `priority`, `assignee`, `label`, `due`, and `orderBy: "dueDate"`.
  - `hasActiveFilters` returns `false` for defaults/status-only and `true` when any of `q`, `priority`, `assignee`, `label`, `due` is set.
- `test/search.test.ts`:
  - `issueWhere` filters by `priority`, `assignee: "me"` (using `currentUserId`), `assignee: "unassigned"`, `assignee: userId`, `label: labelId`, `due: "overdue"` (excludes `CLOSED`!), `due: "soon"` (today through +3d inclusive, excludes `CLOSED` and overdue!), `due: "none"`, and combinations with `q` + `status`.
  - `issueOrderBy("dueDate", "asc")` and `("dueDate", "desc")` both place undated issues (`dueDate: null`) at the bottom.
  - `countIssues(group.id, { priority: "HIGH", due: "overdue" }, { currentUserId, now })` returns accurate per-status counts (`CLOSED: 0` for `overdue`).
- `test/board.test.ts`:
  - `getBoard` filters columns by `priority`, `label`, `assignee: "me"`, `due: "overdue"`, and returns `labels` (sorted by `name ASC`) and ISO `dueDate` on each `BoardIssue`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run test/issueQuery.test.ts test/search.test.ts test/board.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `lib/issueQuery.ts`, `lib/overview.ts`, `lib/boardCards.ts`, and `lib/board.ts`**

- Keep `lib/issueQuery.ts` browser-safe (import only types from `@prisma/client`; import `parseId`, `PRIORITIES`, `STATUSES`, `UNASSIGNED_VALUE`, `DUE_FILTERS`, `DUE_SOON_DAYS`, `addDaysIso`, `parseIsoDate`, `todayIsoUtc`, `ASSIGNEE_ME`).
- In `issueWhere`: combine `status` and `due` cleanly using `AND` when both `status` and `due: "overdue" | "soon"` are present (so `status: "CLOSED"` + `due: "overdue"` returns 0 matches rather than overwriting `status`!).
- In `countIssues` and `getBoard`: normalize `typeof filter === "string" ? { q: filter } : (filter ?? {})` so existing callers remain backward-compatible.
- In `getBoard`: select `dueDate` and `labels: { include: { label: { select: { id: true, name: true, color: true } } }, orderBy: { label: { name: "asc" } } }`, mapping `dueDate: toIsoDate(issue.dueDate)` and `labels: issue.labels.map(l => ({ id: l.label.id, name: l.label.name, color: l.label.color as LabelColor }))`.

- [ ] **Step 4: Run tests, typecheck, and lint**

Run: `npx vitest run test/issueQuery.test.ts test/search.test.ts test/board.test.ts test/overview.test.ts && npm run typecheck && npm run lint`
Expected: PASS, 0 errors.

- [ ] **Step 5: Commit**

```bash
git add lib/issueQuery.ts lib/overview.ts lib/boardCards.ts lib/board.ts test/issueQuery.test.ts test/search.test.ts test/board.test.ts
git commit -m "feat: extend issue query, counts, and board with advanced filters and due-date sorting"
```

---

### Task 5: Transactional bulk actions API (`POST /api/groups/[groupId]/issues/bulk`)

**Files:**
- Modify: `app/validationSchema.ts`
- Create: `lib/bulkIssues.ts`
- Create: `app/api/groups/[groupId]/issues/bulk/route.ts`
- Create: `test/bulkIssues.test.ts`

**Interfaces:**
- Consumes: `lib/bulkConstants.ts` (`MAX_BULK_ISSUES`), `lib/issueLabelsConstants.ts` (`MAX_LABELS_PER_ISSUE`), `lib/dueDate.ts` (`parseIsoDate`, `toIsoDate`), `lib/permissions.ts` (`canEditIssue`, `canAssignIssue`, `canDeleteIssue`), `lib/notifications.ts` (`notifyInvolved`), `lib/attachments.ts` (`enqueueStorageDeletes`, `scheduleStorageDelete`), `lib/realtime.ts` (`signal`), `lib/push.ts` (`sendPush`).
- Produces:
  - `bulkIssueSchema` in `app/validationSchema.ts`.
  - `bulkUpdateIssues({ groupId, actor, issueIds, action })` in `lib/bulkIssues.ts` returning `{ count: number; recipients: string[]; pushJobs: { issueId: number; recipientIds: string[]; events: PushEvent[] }[]; queuedDeletes: QueuedStorageDelete }`.
  - `POST /api/groups/[groupId]/issues/bulk` -> `200 { count: number }`.

- [ ] **Step 1: Write failing tests in `test/bulkIssues.test.ts`**

Test:
- Unauthenticated gets `401`; outsider gets `404`.
- Rejects empty `issueIds` (`400`), > `MAX_BULK_ISSUES` (`400`), duplicate/non-positive IDs normalized/rejected cleanly, cross-group/missing issue ID (`404` with zero mutations).
- Owner bulk-updates `status`, `priority`, `assign` (and unassign `null`), `dueDate` (and clear `null`), `addLabel`, `removeLabel`, and `delete`:
  - `status` & `assign` record `IssueChange`, create `Notification`, fire `signal({ groupId, notify })`, and trigger Web Push (`sendNotification` mock) only for changed issues.
  - `priority` & `dueDate` record `IssueChange` (no push/noti).
  - `addLabel` adds label idempotently (skipping issues that already have it), rejects foreign-group `labelId` (`400`), and rejects (`400`) when an issue would exceed `MAX_LABELS_PER_ISSUE` (rolling back all issues atomically).
  - `removeLabel` removes label from selected issues.
  - `delete` deletes selected issues, enqueues their `Attachment` keys into `PendingStorageDelete`, and triggers `deleteObjects` via `after()`.
- Member RBAC enforcement (atomic all-or-nothing):
  - Member can bulk `status`/`priority`/`dueDate`/`addLabel` across issues they authored or are assigned to, but including 1 uneditable issue returns `403` and leaves ALL issues untouched.
  - Member assigned to an issue (not author) gets `403` on bulk `assign` and bulk `delete` (even though `canEditIssue` is true), with zero mutations.
  - Bulk `assign` to a non-member user ID returns `400`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/bulkIssues.test.ts`
Expected: FAIL (module missing).

- [ ] **Step 3: Implement `bulkIssueSchema`, `lib/bulkIssues.ts`, and `app/api/groups/[groupId]/issues/bulk/route.ts`**

- In `lib/bulkIssues.ts` inside a single `prisma.$transaction`:
  1. Deduplicate and sort `issueIds` ascending (`uniqueIds`).
  2. If `action.type === "assign"` and `action.assignedToUserId !== null`: lock `GroupMember` row (`SELECT 1 FROM "GroupMember" WHERE "groupId" = ${groupId} AND "userId" = ${action.assignedToUserId} FOR SHARE`); if empty throw `AccessError(400, "Assignee must be a group member")`.
  3. Lock issues in ascending ID order: `SELECT * FROM "Issue" WHERE "groupId" = ${groupId} AND "id" IN (${Prisma.join(uniqueIds)}) ORDER BY "id" ASC FOR UPDATE`. If `locked.length !== uniqueIds.length`, throw `AccessError(404, "Not found")`.
  4. Re-check permissions on every locked issue (`canAssignIssue` for `assign`, `canDeleteIssue` for `delete`, `canEditIssue` for all other actions); throw `403` on first failure so the transaction rolls back atomically.
  5. Validate `labelId` belongs to `groupId` (`400` if not) for `addLabel`/`removeLabel`. For `addLabel`, check per-issue existing label counts to enforce `MAX_LABELS_PER_ISSUE` (`400`).
  6. Execute the mutation, write `IssueChange` & `notifyInvolved` where applicable, or enqueue `PendingStorageDelete` before `tx.issue.deleteMany` on `delete`.
- In `app/api/groups/[groupId]/issues/bulk/route.ts`:
  - Call `bulkUpdateIssues`, then `scheduleStorageDelete(result.queuedDeletes)`, `signal({ groupId: group.id, notify: result.recipients })`, and for each `job` in `result.pushJobs` call `sendPush(job)`. Return `200 { count: result.count }`.

- [ ] **Step 4: Run tests, typecheck, and lint**

Run: `npx vitest run test/bulkIssues.test.ts && npm run typecheck && npm run lint`
Expected: PASS, 0 errors.

- [ ] **Step 5: Commit**

```bash
git add app/validationSchema.ts lib/bulkIssues.ts "app/api/groups/[groupId]/issues/bulk/route.ts" test/bulkIssues.test.ts
git commit -m "feat: add transactional bulk issue actions API"
```

---

### Task 6: Labels & Due Date UI + Demo Seed

**Files:**
- Create: `app/_components/LabelBadge.tsx`
- Create: `app/_components/DueDateBadge.tsx`
- Modify: `app/_components/index.ts`
- Create: `app/issues/_components/LabelPicker.tsx`
- Create: `app/issues/[id]/DueDateSelect.tsx`
- Modify: `app/issues/_components/IssueForm.tsx`
- Modify: `app/issues/[id]/IssueDetails.tsx`
- Modify: `app/issues/[id]/page.tsx`
- Modify: `app/issues/[id]/edit/page.tsx`
- Modify: `lib/demoSeed.ts`
- Modify: `test/demoSeed.test.ts`

**Interfaces:**
- Consumes: `lib/issueLabelsConstants.ts`, `lib/dueDate.ts`, `GET/POST /api/groups/[groupId]/labels`, `PATCH/DELETE /api/groups/[groupId]/labels/[labelId]`, `POST /api/issue`, `PATCH /api/issue/[id]`.
- Produces:
  - `LabelBadge({ label, size? }: { label: LabelDto; size?: "1" | "2" })`
  - `DueDateBadge({ dueDate, status, todayIso? }: { dueDate: string | null; status: Status; todayIso?: string })`
  - `LabelPicker({ groupId, selectedIds, onChange, disabled?, canManage? })` — renders trigger button + Radix `Popover` with label search, toggle list, and inline Create / Edit / Delete label controls using the 10 `LABEL_COLORS` swatches (uses React Query `["labels", groupId]` and calls `reread(queryClient, ["labels", groupId])` after label CRUD).
  - `IssueLabelsSelect({ issueId, groupId, initialLabels, disabled })` (exported from `LabelPicker.tsx` as `"use client"`) — wraps `LabelPicker` for `IssueDetailPage` sidebar, persisting toggles via `PATCH /api/issue/${issueId}` + `router.refresh()`.
  - `DueDateSelect({ issueId, dueDate, disabled })` — inline `<input type="date">` + Clear button calling `PATCH /api/issue/${issueId}`.

- [ ] **Step 1: Write failing demo-seed test in `test/demoSeed.test.ts`**

Add assertions to `test/demoSeed.test.ts` verifying that `seedDemo(prisma, fixedNow)`:
- Creates the 6 demo labels (`Bug`, `Feature`, `UX`, `Performance`, `Security`, `Docs`) in the demo group and attaches labels to demo issues (`issueLabel.count > 0`).
- Populates a mix of `dueDate` values across demo issues (at least 1 overdue open issue `< fixedNow`, at least 1 due-soon open issue within `DUE_SOON_DAYS`, at least 1 upcoming issue, and at least 1 undated issue).
- Remains idempotent on re-run (previous demo labels cascade cleanly without duplicates).

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/demoSeed.test.ts`
Expected: FAIL (0 labels and 0 due dates seeded).

- [ ] **Step 3: Build UI components and update `IssueForm`, Issue Detail/Edit pages, and `lib/demoSeed.ts`**

- `app/_components/LabelBadge.tsx`: Radix `<Badge variant="soft" color={label.color} radius="full" size={size}>` with subtle dot and truncated label name.
- `app/_components/DueDateBadge.tsx`: returns `null` if `!dueDate`; uses `getDueDateState` and `formatDueDate` to render `<Badge variant="soft" color={state === "overdue" ? "red" : state === "soon" ? "amber" : "gray"} size="1">` with `Calendar` / `AlertCircle` icon (`lucide-react`).
- `app/issues/_components/LabelPicker.tsx`:
  - Uses Radix `Popover.Root` + `Popover.Content` (all borders with `border-[--gray-6]`, no hardcoded white/black!).
  - Toggle view: search input, list of group labels with checkboxes + `LabelBadge` + pencil icon (edit) and trash icon (delete with `ConfirmDialog`), plus `+ Create label` button (disabled at `MAX_LABELS_PER_GROUP`).
  - Create/Edit view inside the popover: name input (`maxLength={MAX_LABEL_NAME_LENGTH}`), 10 color swatch buttons (`LABEL_COLORS`) with accessible `aria-label` and selected ring, Save & Back buttons.
  - Works in both modes: controlled (`IssueForm`) and auto-save wrapper (`IssueLabelsSelect` inside `IssueDetailPage` sidebar that calls `PATCH /api/issue/${issueId}` + `router.refresh()`).
- `app/issues/[id]/DueDateSelect.tsx`: `<input type="date">` styled cleanly with Radix tokens (`border border-[--gray-7] bg-[--color-surface] text-[--gray-12]`) + Clear button when a date is set; calls `PATCH /api/issue/${issueId}` + `reread(queryClient, ["activity", issueId])` + `router.refresh()`.
- `app/issues/_components/IssueForm.tsx`: accept `initialLabelIds?: number[]`; add `dueDate` (`<input type="date">`, initialized as `toIsoDate(issue?.dueDate) ?? ""`, normalizing `""` -> `null` before sending to `POST /api/issue` or `PATCH /api/issue/${issue.id}`) and `labelIds` (`Controller` wrapping `LabelPicker` + selected `LabelBadge` pills so toggling marks `dirtyFields.labelIds` cleanly).
- `app/issues/[id]/page.tsx`, `IssueDetails.tsx`, `edit/page.tsx`: query issue `labels` ordered by `label.name ASC`, render `LabelBadge` pills and `DueDateBadge` on `IssueDetails`, render `DueDateSelect` and `LabelPicker` in the sidebar, and pass `initialLabelIds` in `edit/page.tsx`.
- `lib/demoSeed.ts`: using ONLY relative imports (`./issueLabelsConstants`, `./dueDate`), seed the 6 labels, attach 1–2 relevant labels per demo issue, and assign relative UTC calendar due dates around `now`.

- [ ] **Step 4: Run tests, dark mode guard, typecheck, and lint**

Run: `npx vitest run test/demoSeed.test.ts test/darkMode.test.ts && npm run typecheck && npm run lint`
Expected: PASS, 0 errors.

- [ ] **Step 5: Commit**

```bash
git add app/_components/LabelBadge.tsx app/_components/DueDateBadge.tsx app/_components/index.ts app/issues/_components/LabelPicker.tsx app/issues/_components/IssueForm.tsx "app/issues/[id]/DueDateSelect.tsx" "app/issues/[id]/IssueDetails.tsx" "app/issues/[id]/page.tsx" "app/issues/[id]/edit/page.tsx" lib/demoSeed.ts test/demoSeed.test.ts
git commit -m "feat: add label picker, due date UI controls, and demo seed data"
```

---

### Task 7: Advanced Filter Bar, List Bulk Action Bar, Board Badges & Full E2E Verification

**Files:**
- Create: `app/dashboard/groups/[groupId]/issues/_components/FilterBar.tsx`
- Create: `app/dashboard/groups/[groupId]/issues/_components/BulkActionBar.tsx`
- Modify: `app/dashboard/groups/[groupId]/issues/_components/IssueTable.tsx`
- Modify: `app/dashboard/groups/[groupId]/issues/_components/Board.tsx`
- Modify: `app/dashboard/groups/[groupId]/issues/page.tsx`
- Create: `e2e/labels-due-bulk.spec.ts`

**Interfaces:**
- Consumes: `lib/issueQuery.ts` (`IssueListQuery`, `hasActiveFilters`, `issueQueryString`, `issueWhere`, `issueOrderBy`), `lib/issueLabelsConstants.ts`, `lib/dueDate.ts`, `lib/bulkConstants.ts`, `app/_components` (`LabelBadge`, `DueDateBadge`, `ConfirmDialog`), `POST /api/groups/[groupId]/issues/bulk`.
- Produces:
  - `FilterBar({ query, groupId, listPath, labels, members })` — renders Priority, Assignee (*Assigned to me*, *Unassigned*, group members), Label, and Due (*Overdue*, *Due in 3 days*, *No due date*) Radix `Select` filters + Clear filters link.
  - `BulkActionBar({ groupId, selectedIds, canAssignAll, canDeleteAll, members, labels, onDone, onClear })` — calls `POST /api/groups/[groupId]/issues/bulk`, shows confirm dialog before delete, refreshes router and clears selection.
  - `IssueTableRow` adds `dueDate: string | null`, `labels: LabelDto[]`, `canDelete: boolean`.

- [ ] **Step 1: Implement `FilterBar.tsx`, `BulkActionBar.tsx`, and wire `GroupIssuesPage`, `IssueTable`, and `Board`**

- `FilterBar.tsx`:
  - Uses Radix `Select.Root` for Priority (`All priorities` + `PRIORITIES`), Assignee (`All assignees`, `Assigned to me`, `Unassigned`, + `members`), Label (`All labels` + `labels` with color dots), Due (`Any due date`, `Overdue`, `Due in 3 days`, `No due date`).
  - On value change, navigates via `router.push(listPath + (issueQueryString(query, { [field]: nextValue, page: 1 }) || ""))`.
  - When `hasActiveFilters(query)` is true, renders a `Clear filters` link that resets `{ q: undefined, priority: undefined, assignee: undefined, label: undefined, due: undefined, page: 1 }` while preserving `view`, `status`, `orderBy`, `dir`.
- `BulkActionBar.tsx`:
  - Compact Radix toolbar (`panel border-[--accent-7] bg-[--accent-2] px-3 py-2`) showing `{selectedIds.length} selected`, dropdown/popover actions for `Status`, `Priority`, `Assignee` (disabled when `!canAssignAll`), `Add label` / `Remove label`, `Due date` (date input + Clear), `Delete` button opening `ConfirmDialog` (disabled when `!canDeleteAll`), and `Clear` button.
  - Uses `useTransition` / busy guard so double-clicks cannot fire duplicate bulk calls.
- `IssueTable.tsx`:
  - Leading checkbox column (`aria-label="Select all editable issues"` in header, per-row checkbox disabled when `!issue.canEdit`).
  - Prune `selectedIds` whenever `issues` change so navigating pages or deleting rows never leaves stale IDs selected.
  - Render up to `MAX_VISIBLE_CARD_LABELS` (3) `LabelBadge` pills + `+N` overflow badge next to/below title, and a sortable `Due` column (`sort: "dueDate"`) rendering `DueDateBadge` (also shown inline on mobile).
- `Board.tsx`:
  - Render up to `MAX_VISIBLE_CARD_LABELS` `LabelBadge` pills + `+N` overflow badge and `DueDateBadge` inside each card (without disturbing existing drag-handle or button `aria-label` selectors tested in `e2e/board.spec.ts`!).
- `app/dashboard/groups/[groupId]/issues/page.tsx`:
  - Fetch group `labels` and `members` (for `FilterBar` and `BulkActionBar` — zero client waterfall on first paint!).
  - Pass full filter object (`{ q, priority, assignee, label, due }`) + `{ currentUserId: actor.userId }` to `countIssues`, `getBoard`, and `issueWhere`.
  - Use `hasActiveFilters(requested)` so filtered-to-empty shows `"No issues match these filters"` + `"Clear filters"` (never `"No issues yet"`!).
  - Use `issueOrderBy(query.orderBy, query.dir)` for List query (`nulls: "last"` on `dueDate`), include `labels` ordered by `label.name ASC`, and pass `canDelete`, `dueDate: toIsoDate(issue.dueDate)`, and `labels` in `IssueTableRow`.

- [ ] **Step 2: Write Playwright E2E test in `e2e/labels-due-bulk.spec.ts`**

Using existing E2E helpers (`e2e/helpers.ts`):
1. Open an issue, open `LabelPicker`, create a new label `"Urgent"` (red), attach it, set a past due date, verify `LabelBadge` and red overdue `DueDateBadge` persist across reload and appear in Activity (`set due date to ...`).
2. Navigate to group List view, filter by Label `"Urgent"` and Due `"Overdue"`, confirm matching issue appears and non-matching issues hide; switch to Board view, verify filters stay active and card shows `"Urgent"` + overdue badge; clear filters.
3. On List view, select 2 issues with checkboxes, use `BulkActionBar` to change Status to `In progress`, verify toast and updated rows persist across reload; select 1 issue and bulk delete via confirmation dialog, verify row disappears.

- [ ] **Step 3: Run full verification suite (Vitest, Typecheck, Lint, and Playwright E2E)**

Run:
- `npm test`
- `npm run typecheck`
- `npm run lint`
- `npm run e2e` *(note: check whether user's `next dev` is running on port 3000 first; `npm run e2e` runs `next build && playwright test` on port 3100 — remove any generated `playwright-report/` before final `npm run lint`!)*

Expected: ALL Vitest files, `tsc --noEmit`, `eslint .`, and Playwright E2E specs pass with 0 failures.

- [ ] **Step 4: Commit**

```bash
git add "app/dashboard/groups/[groupId]/issues" e2e/labels-due-bulk.spec.ts
git commit -m "feat: add advanced filter bar, bulk action bar, board badges, and E2E tests"
```
