# Labels, Due Dates, Advanced Filters & Bulk Actions: Design

Approved approach: **Approach A** (relational group labels with inline Trello/Linear-style management, SQL `DATE` due dates, unified URL filter builder across List & Board, single transactional bulk API).

## Intent & Why

- Make the app's issue triage workflow feel complete and polished for **portfolio/demo showcase** while keeping the existing clean architecture.
- Visitors clicking *Try the demo* (where the Demo user is already `OWNER`) should immediately see colorful issue labels, overdue/due-soon badges, live multi-facet filtering on both List and Board, and working bulk updates.

## Goals, Non-Goals & Anti-Goals

### Goals
- **Labels / Tags**: Per-group colored labels that any group member can create, rename, recolor, and delete inline inside a label picker popover (without navigating away from the issue), and attach/detach on issues they can edit.
- **Due date / Deadline**: Optional calendar date on every issue, inline editable from Issue Detail and Create/Edit Issue forms, visible as status-aware badges (`Overdue`, `Due soon`, or date) on List, Board, and Issue Detail, sortable on List, and recorded in Activity history (`IssueChange`).
- **Advanced Filters**: Filter both List and Board via shareable URL params by `priority`, `assignee` (including *Assigned to me* and *Unassigned*), `label`, and `due` (`overdue`, `soon`, `none`), alongside existing `status` and `q` search.
- **Bulk Actions**: Multi-select checkboxes on List view with an inline bulk toolbar to update `Status`, `Priority`, `Assignee`, `Add/Remove Label`, `Set/Clear Due Date`, or `Delete` selected issues in one atomic server transaction.
- **Demo Data**: Seed realistic labels and due dates (overdue, due within 3 days, upcoming, and undated) in `lib/demoSeed.ts`.

### Non-Goals
- Changing existing Issue RBAC rules (`canEditIssue`, `canAssignIssue`, `canDeleteIssue` stay as documented in `lib/permissions.ts` and `README.md`).
- Dedicated Group "Labels" tab in `GroupTabs`.
- Bulk actions on Board view (Bulk actions live on List view only).
- Export CSV, subtasks/checklists, milestones/sprints, keyboard shortcuts, or reminder emails/Web Push for due dates or label changes (Web Push remains strictly for `ASSIGNEE`, `STATUS`, `COMMENT`).
- Multi-label AND/OR boolean query builder (single `label` filter at a time; keeps URL & UI clean). *[Assistant call]*

### Anti-Goals
- Hardcoding custom hex colors that fail light/dark contrast or break `test/darkMode.test.ts`.
- Timezone off-by-one bugs where a due date shifts by one day between server filter (`due=overdue`) and browser display.
- Partial/half-applied bulk updates when a member selects an issue they lack permission to modify, or deadlocks when two users bulk-update overlapping issue sets concurrently.
- Letting bulk delete orphan R2 attachment objects.

## Constraints

- **Branch hygiene**: Cut a clean feature branch (e.g. `feat/labels-due-bulk`) from `main` before adding the new Prisma migration and feature code.
- **Database safety**: Never run local migrations against `.env` (production Neon). Target local Postgres (`127.0.0.1:5433`) via `.env.development.local` / `.env.test.local`.
- **Existing architecture rules**:
  - `lib/permissions.ts` stays pure (no DB/IO).
  - `lib/access.ts` remains the sole auth/membership gate (`404` for outsiders).
  - Constants/limits live in dedicated `lib/*Constants.ts` modules (never inline magic values in components or routes).
  - Browser-imported `lib/*` modules must not import Prisma runtime values (types only).
  - `lib/demoSeed.ts` uses relative imports only (no `@/` aliases).
  - Socket.IO `signal()` carries IDs only (`groupId`, optional `issueId`, optional `notify`).
  - Dark mode guard (`test/darkMode.test.ts`): no `bg-white`, `bg-black`, `text-black`; every Tailwind `border`/`divide` utility must include a Radix color token (`border-[--gray-6]`, etc.).

## Approaches Considered

1. **Approach A (Selected) — Relational Labels + Inline Management + Unified URL Filters + Single Transactional Bulk API**:
   - `Label` + `IssueLabel` tables using Radix theme color names, `Issue.dueDate` as `@db.Date`, `IssueField.DUE_DATE`, inline label picker/manager popover, unified `issueWhere` across List/Board/StatusTiles, and one `POST /api/groups/[groupId]/issues/bulk` transactional endpoint.
   - *Trade-off*: Adds two clean API families (`/labels`, `/issues/bulk`) in exchange for atomic bulk updates, deadlock-safe locking, R2 cleanup on bulk delete, and zero extra navigation tabs.
2. **Approach B (Rejected) — Dedicated Labels Tab + Client-Side `Promise.allSettled` Bulk Loops**:
   - Separate `Issues | Labels | Members` tab and client-side fan-out to existing `PATCH`/`DELETE /api/issue/[id]`.
   - *Trade-off*: Slightly less backend code, but clunkier UX (leaving the issue to create a label) and noisy partial-failure fan-out requests/signals during bulk operations.

## Data Model & Migration

Single Prisma migration adding:

1. **`LabelColor` palette**: Stored as `String @db.VarChar(20)` validated by Zod against a curated Radix Themes color list in `lib/issueLabelsConstants.ts`:
   `["red", "orange", "amber", "green", "teal", "blue", "indigo", "purple", "pink", "gray"]` (all native Radix `<Badge color={...}>` values, guaranteeing light & dark legibility). *[Assistant call]*
2. **`Label` model**:
   ```prisma
   model Label {
     id        Int          @id @default(autoincrement())
     groupId   Int
     group     Group        @relation(fields: [groupId], references: [id], onDelete: Cascade)
     name      String       @db.VarChar(32)
     color     String       @db.VarChar(20)
     createdAt DateTime     @default(now())
     issues    IssueLabel[]

     @@unique([groupId, name])
     @@index([groupId])
   }
   ```
   - Case-insensitive uniqueness per group is enforced inside a transaction under a `Group` row lock (`SELECT "id" FROM "Group" WHERE "id" = ${groupId} FOR UPDATE`) by checking `name: { equals: trimmed, mode: "insensitive" }` (returns `409` on duplicate) before insert/rename, which also serializes the `MAX_LABELS_PER_GROUP` cap. *[Assistant call]*
3. **`IssueLabel` join model**:
   ```prisma
   model IssueLabel {
     issueId Int
     issue   Issue @relation(fields: [issueId], references: [id], onDelete: Cascade)
     labelId Int
     label   Label @relation(fields: [labelId], references: [id], onDelete: Cascade)

     @@id([issueId, labelId])
     @@index([labelId])
   }
   ```
4. **`Issue.dueDate` & `IssueField.DUE_DATE`**:
   - On `Issue`: `dueDate DateTime? @db.Date` + `@@index([groupId, dueDate])`.
   - On `IssueField` enum: add `DUE_DATE`.
   - On `Group`: add `labels Label[]`.
   - On `Issue`: add `labels IssueLabel[]`.

## Constants & Shared Pure Helpers

- **`lib/issueLabelsConstants.ts`** (browser + server safe, zero Prisma runtime imports):
  - `LABEL_COLORS = ["red", "orange", "amber", "green", "teal", "blue", "indigo", "purple", "pink", "gray"] as const`
  - `DEFAULT_LABEL_COLOR = "blue"`
  - `MAX_LABEL_NAME_LENGTH = 32`
  - `MAX_LABELS_PER_GROUP = 25`
  - `MAX_LABELS_PER_ISSUE = 10`
  - `LabelColor`, `LabelDto = { id: number; name: string; color: LabelColor }`
- **`lib/dueDate.ts`** (browser + server safe, zero Prisma runtime imports):
  - `DUE_SOON_DAYS = 3` (inclusive: today through today + 3 days). *[Assistant call]*
  - `DUE_FILTERS = ["overdue", "soon", "none"] as const` (`DueFilter`)
  - `ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/`
  - `parseIsoDate(value: string): Date | null` — validates real calendar dates (rejects `"2026-02-30"`) and returns UTC midnight `Date`.
  - `toIsoDate(date: Date | null | undefined): string | null` — returns `"YYYY-MM-DD"` in UTC.
  - `todayIsoUtc(now?: Date): string` — returns current UTC calendar date `"YYYY-MM-DD"`.
  - `getDueDateState(dueDate: string | null, status: Status, todayIso?: string): "none" | "overdue" | "soon" | "upcoming" | "done"`:
    - `null` → `"none"`
    - `status === "CLOSED"` → `"done"` (never highlighted red/overdue when closed!)
    - `dueDate < todayIso` → `"overdue"`
    - `dueDate <= addDaysIso(todayIso, DUE_SOON_DAYS)` → `"soon"`
    - otherwise → `"upcoming"`
  - `formatDueDate(dueDate: string, todayIso?: string): string` — concise human label (e.g. `"Today"`, `"Tomorrow"`, `"2d overdue"`, `"Dec 30"`, or `"Jan 5, 2027"` when in another year).
  - **Timezone consistency**: Both server `issueWhere` (`due=overdue` / `due=soon`) and UI `DueDateBadge` evaluate against **UTC calendar date** (`todayIsoUtc()`), so filter results and badges always match and SSR never produces hydration mismatches. *[Assistant call]*
- **`lib/bulkConstants.ts`** (browser + server safe):
  - `MAX_BULK_ISSUES = 50`
  - `ASSIGNEE_ME = "me"`

## Permissions (`lib/permissions.ts`)

- Existing functions (`canEditIssue`, `canAssignIssue`, `canDeleteIssue`, etc.) stay **unchanged**.
- Add pure helper:
  - `canManageLabels(_actor: Actor): boolean => true` — any group member (Owner or Member, including Demo user inside the demo group) can create, rename, recolor, and delete labels in their group.
- Attaching/detaching labels on an issue and setting/clearing an issue's `dueDate` require `canEditIssue(actor, issue)`.
- Bulk action permission mapping per issue:
  - `status`, `priority`, `addLabel`, `removeLabel`, `dueDate` → `canEditIssue(actor, issue)`
  - `assign` → `canAssignIssue(actor, issue)`
  - `delete` → `canDeleteIssue(actor, issue)`

## API Contracts

### 1. Group Labels
- **`GET /api/groups/[groupId]/labels`**
  - Auth: `requireMembership(groupId)`.
  - Returns `{ labels: LabelDto[] }` ordered by `name ASC`.
- **`POST /api/groups/[groupId]/labels`**
  - Auth: `requireMembership(groupId)` + `canManageLabels(actor)`.
  - Body: `{ name: string (1..32, trimmed, no NUL), color: LabelColor }`.
  - Transaction locks `Group`, checks `count < MAX_LABELS_PER_GROUP` (`400` if full), checks case-insensitive duplicate (`409` if exists), creates label.
  - Fires `signal({ groupId })`. Returns `201 { label }`.
- **`PATCH /api/groups/[groupId]/labels/[labelId]`**
  - Auth: `requireMembership(groupId)` + `canManageLabels(actor)`.
  - Body: `{ name?: string, color?: LabelColor }` (at least one field required).
  - Verifies label belongs to `groupId` (`404` otherwise), checks case-insensitive uniqueness on rename (`409`), updates.
  - Fires `signal({ groupId })`. Returns `200 { label }`.
- **`DELETE /api/groups/[groupId]/labels/[labelId]`**
  - Auth: `requireMembership(groupId)` + `canManageLabels(actor)`.
  - Verifies label belongs to `groupId` (`404` if missing), deletes (`IssueLabel` rows cascade).
  - Fires `signal({ groupId })`. Returns `200 {}`.

### 2. Single Issue Create & Patch
- **`POST /api/issue`**
  - Accepts optional `dueDate?: string | null` (`"YYYY-MM-DD"`) and `labelIds?: number[]` (max `MAX_LABELS_PER_ISSUE`, deduplicated).
  - Validates all `labelIds` exist in `group.id` (`400` if any invalid/foreign) inside a transaction, creates issue + `IssueLabel` rows.
- **`PATCH /api/issue/[id]`** (`updateIssue` in `lib/issues.ts`)
  - Accepts optional `dueDate?: string | null` and `labelIds?: number[]` (max `MAX_LABELS_PER_ISSUE`).
  - Both require `canEditIssue(actor, issue)`.
  - `dueDate`: if changed, updates `Issue.dueDate` and writes an `IssueChange` row with `field: "DUE_DATE"`, `oldValue: toIsoDate(issue.dueDate)`, `newValue: toIsoDate(nextDueDate)`. No notification or Web Push is created for `DUE_DATE`.
  - `labelIds`: validates all IDs belong to `issue.groupId` (`400` otherwise), diffs against existing `IssueLabel` rows (adding missing, deleting removed) inside the same `lockIssue` transaction. No `IssueChange` row, notification, or Web Push is created for label changes. *[Assistant call]*
  - `changeText` in `lib/labels.ts` renders `DUE_DATE` cleanly (`set due date to ...`, `changed due date from ... to ...`, `removed the due date`).

### 3. Transactional Bulk Actions
- **`POST /api/groups/[groupId]/issues/bulk`**
  - Auth: `requireMembership(groupId)`.
  - Body (Zod discriminated union):
    ```ts
    {
      issueIds: number[]; // unique positive ints, length 1..MAX_BULK_ISSUES (50)
      action:
        | { type: "status"; status: Status }
        | { type: "priority"; priority: Priority }
        | { type: "assign"; assignedToUserId: string | null }
        | { type: "addLabel"; labelId: number }
        | { type: "removeLabel"; labelId: number }
        | { type: "dueDate"; dueDate: string | null }
        | { type: "delete" };
    }
    ```
  - Execution inside `prisma.$transaction`:
    1. Lock membership if `assign` with non-null `assignedToUserId` (`FOR SHARE`, matching `updateIssue` lock order `GroupMember` before `Issue` to avoid deadlocks with `removeMember`!).
    2. Lock all targeted issues in ascending ID order: `SELECT * FROM "Issue" WHERE "groupId" = ${groupId} AND "id" IN (...) ORDER BY "id" ASC FOR UPDATE`.
    3. If `locked.length !== uniqueIds.length`, throw `AccessError(404, "Not found")`.
    4. Validate action target (`labelId` belongs to `groupId`, or `assignedToUserId` is a group member; for `addLabel`, verify adding the label does not exceed `MAX_LABELS_PER_ISSUE` on any issue that doesn't already have it).
    5. Check exact permission (`canEditIssue` / `canAssignIssue` / `canDeleteIssue`) on **every** locked issue. If any fails, throw `AccessError(403, ...)` (atomic all-or-nothing rollback).
    6. Apply changes:
       - `status` / `priority` / `assign` / `dueDate`: update only issues whose value actually changed, record `IssueChange` entries, create `Notification` entries via `notifyInvolved` for `status`/`assign`, and collect `pushEvents` + `recipients`.
       - `addLabel`: `issueLabel.createMany({ skipDuplicates: true })` for issues lacking the label.
       - `removeLabel`: `issueLabel.deleteMany({ where: { issueId: { in: uniqueIds }, labelId } })`.
       - `delete`: query all `Attachment` rows for `issueId IN (...)`, enqueue them via `enqueueStorageDeletes(tx, attachments)`, then `tx.issue.deleteMany({ where: { id: { in: uniqueIds }, groupId } })`.
  - After transaction commits:
    - If `delete`: call `scheduleStorageDelete(queued)`.
    - Send Socket.IO `signal({ groupId, notify: allRecipients })`. Because `LiveRefresh` treats a signal without `issueId` as matching every open page in `groupId`, both the group List/Board and any open `/issues/[id]` page refresh automatically. Also update `app/_realtime/LiveRefresh.tsx` to call `reread(queryClient, ["labels", groupId])` alongside `["members", groupId]` so open `LabelPicker` and `FilterBar` caches stay live when teammates edit labels.
    - For `status` / `assign`: schedule `sendPush` for changed issues with recipients.
  - Returns `200 { updatedCount: number }` (or `{ deletedCount: number }` / unified `{ count: number }`).

## Filtering & Sorting (`lib/issueQuery.ts`, `lib/overview.ts`, `lib/board.ts`)

- Extend `IssueListQuery`:
  ```ts
  export type IssueListQuery = {
    status?: Status;
    priority?: Priority;
    /** "me", "unassigned", or a userId */
    assignee?: string;
    label?: number;
    due?: DueFilter;
    orderBy: SortField; // "title" | "priority" | "status" | "dueDate" | "createdAt"
    dir: "asc" | "desc";
    page: number;
    q?: string;
    view: "list" | "board";
  };
  ```
- `issueWhere(groupId, filters, { currentUserId, now }?)` handles:
  - `status`, `priority`, `q` (existing LIKE escaping)
  - `assignee`:
    - `"me"` → `assignedToUserId: currentUserId`
    - `"unassigned"` → `assignedToUserId: null`
    - any other non-empty string (no NUL) → `assignedToUserId: assignee`
  - `label`: `labels: { some: { labelId: label } }`
  - `due`:
    - `"overdue"` → `dueDate: { lt: todayUtc }`, `status: { not: "CLOSED" }`
    - `"soon"` → `dueDate: { gte: todayUtc, lte: soonUtc }`, `status: { not: "CLOSED" }`
    - `"none"` → `dueDate: null`
- **StatusTiles & Empty States**:
  - `countIssues(groupId, filters, ctx)` counts issues matching all active filters **except** `status`, so the 4 status tiles stay accurate and sum to the table total for any filter combination!
  - Note for `due=overdue` / `due=soon`: the `Closed` tile naturally shows `0` because closed issues are never overdue/due soon.
  - `GroupIssuesPage` uses `hasActiveFilters(requested)` (`q || priority || assignee || label || due`) to distinguish *"No issues yet"* (truly empty group) from *"No issues match these filters"* (with a *Clear filters* button that keeps `view`).
  - `ViewSwitch` preserves all active filters (`q`, `priority`, `assignee`, `label`, `due`) when toggling between List and Board!
- **Sorting by `dueDate`**:
  - List view uses `orderBy: [{ dueDate: { sort: query.dir, nulls: "last" } }, { id: "desc" }]` so undated issues always stay at the bottom.
  - Board view keeps its fixed column ordering (`priority ASC`, `id DESC`).

## UI & Demo Data

1. **Shared Components**:
   - `app/_components/LabelBadge.tsx`: compact Radix `<Badge variant="soft" color={label.color} radius="full">` pill (automatically adapts to light/dark mode).
   - `app/_components/DueDateBadge.tsx`: compact date badge with calendar/alert icon — red for `overdue`, amber for `soon`, gray for `upcoming`/`done`.
   - `app/issues/_components/LabelPicker.tsx`: Radix `Popover` used in **Issue Detail sidebar** (saves immediately via `PATCH /api/issue/[id]`) and **IssueForm** (controlled `value: number[]` / `onChange`). Includes search input, checkboxes for group labels, and an inline **"Create / Manage labels"** mode (name input + 10 Radix color swatches + edit/delete with confirmation) backed by React Query `["labels", groupId]`.
   - `app/issues/[id]/DueDateSelect.tsx`: inline `<input type="date">` + Clear button in Issue Detail sidebar saving via `PATCH /api/issue/[id]`, disabled when `!canEditIssue`.
   - `app/issues/_components/IssueForm.tsx`: adds `Due date` (`<input type="date">`) and `Labels` (`LabelPicker`) fields for both creating and editing an issue.
2. **Group Issues Page (`List` & `Board`)**:
   - `FilterBar.tsx`: compact filter row next to/below `SearchBox` with dropdowns for **Priority**, **Assignee** (*Assigned to me*, *Unassigned*, group members), **Label** (group labels with color dots), **Due** (*Overdue*, *Due in 3 days*, *No due date*), and a **Clear filters** link when any filter is active. Changing any filter updates the URL and resets `page` to `1`.
   - `IssueTable.tsx`:
     - Adds leading **Checkbox column** (`select all editable on page` in header + per-row checkbox disabled when `!issue.canEdit`).
     - Renders up to 3 `LabelBadge` pills (+ `+N` overflow indicator) below/beside the issue title and a sortable **Due** column with `DueDateBadge` (also shown inline on mobile).
     - Clears selection automatically when `issues` or URL query changes (or prunes IDs no longer in view).
     - Shows `BulkActionBar.tsx` above the table whenever `selectedIds.length > 0`: selected count badge, menus for `Status`, `Priority`, `Assignee` (disabled if any selected row has `!canAssign`), `Label` (Add / Remove), `Due date` (date picker + Clear), `Delete` button with `ConfirmDialog` (disabled if any selected row has `!canDelete`), and `Clear selection`.
   - `Board.tsx`: renders `LabelBadge` pills (up to 3 + `+N`) and `DueDateBadge` on each card; uses filtered `getBoard(group.id, actor, requested)`.
3. **Demo Seed (`lib/demoSeed.ts`)**:
   - Creates 6 labels in the Demo group: `Bug` (`red`), `Feature` (`blue`), `UX` (`purple`), `Performance` (`orange`), `Security` (`amber`), `Docs` (`teal`).
   - Tags demo issues with 1–2 relevant labels each and assigns due dates across open/in-progress issues relative to `now` (e.g. a few overdue `-3d`/`-1d`, several due soon `+1d`/`+2d`, some upcoming `+7d`/`+14d`, and some undated) so every filter and badge shines immediately on the live demo.

## Left to the Builder

- Exact Radix spacing, popover widths, responsive breakpoints, and icon choices (`lucide-react` / `@radix-ui/react-icons`) consistent with existing components.
- Exact toast wording and error copy following existing repo style (`"Labels updated"`, `"Due date updated"`, `"3 issues updated"`, etc.).
- Internal test helper layout and Vitest / Playwright test organization.

## Easy to Get Wrong

- **Deadlock in bulk actions**: locking issues in arbitrary client-supplied order can deadlock two concurrent bulk requests; always sort unique `issueIds` ascending before `FOR UPDATE`, and lock `GroupMember FOR SHARE` *before* `Issue FOR UPDATE` on bulk `assign`.
- **RBAC bypass in bulk actions**: a member selecting 1 own issue + 1 someone-else's issue in a tampered request must fail atomically (`403`), and `assign`/`delete` must check `canAssignIssue`/`canDeleteIssue` (not `canEditIssue`).
- **R2 orphan leak on bulk delete**: bulk `delete` MUST collect attachments and call `enqueueStorageDeletes` inside the same transaction before `issue.deleteMany`.
- **Realtime `LiveRefresh` label cache**: `app/_realtime/LiveRefresh.tsx` must also call `reread(queryClient, ["labels", groupId])` so teammates editing/deleting labels see live updates in open pickers and filters.
- **Closed issues showing red Overdue**: `CLOSED` issues with past `dueDate` must never match `due=overdue` or show a red overdue badge.
- **Nulls-last due date sort**: `orderBy=dueDate&dir=asc` must place issues with `dueDate = null` at the bottom, not the top.
- **Hidden inputs in `SearchBox`**: `SearchBox` preserves other query params via hidden inputs; extending `issueQueryString` ensures searching keeps `priority`, `assignee`, `label`, and `due`.
- **Dark mode guard**: every border/background class in new components (`LabelPicker`, `FilterBar`, `BulkActionBar`, `DueDateSelect`) must use Radix tokens and pass `test/darkMode.test.ts`.
