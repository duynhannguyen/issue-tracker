# Collaboration Batch 1 (Reactions, `@mention`, 1-Level Replies) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add emoji reactions (native OS emoji via `frimousse`, no notifications), `@mention` autocomplete and notifications (stored by `userId`), and 1-level threaded replies to issue comments — plus clean up five deferred minors from earlier parts.

**Architecture:** Extend the existing `Comment` / `Notification` / `listActivity` pipeline without replacing `react-markdown`, `lib/access.ts`, `lib/permissions.ts`, or the signal-only Socket.IO design. Every new pure constant and helper lives in browser-safe `lib/*` modules with no Prisma imports (`lib/activityConstants.ts`, `lib/reactions.ts`, `lib/mentions.ts`). Permissions stay pure in `lib/permissions.ts`, outsiders always get `404` through `lib/access.ts`, and realtime continues sending only IDs via `signal()`.

**Tech Stack:** Next.js 16, React 19, Radix Themes 3.3, Tailwind CSS 3.3, Prisma 5, PostgreSQL, TanStack Query 5, `react-markdown` 10, `frimousse`, Zod 3, Vitest 5, Playwright.

**Spec:** Agreed design from this conversation (no separate spec file):
- Keep `react-markdown` (no replacement; do not add `remark-gfm` or Tiptap in this batch).
- Emoji reactions use `frimousse` (native OS emoji) plus 6 quick-react presets; reactions **never** create `Notification` rows.
- `@mention` stores `@[Display Name](mention:<userId>)` inside `Comment.body`, filters targets to current group members, and resolves current names on read.
- Threaded replies are flat 1-level (`parentId = rootComment.id`).

## Global Constraints

- Follow the repository's existing rules: `lib/permissions.ts` stays pure (no DB imports); `lib/access.ts` is the only auth/membership gate; outsiders always receive `404`.
- Browser-imported modules (`lib/reactions.ts`, `lib/mentions.ts`, `lib/activityConstants.ts`, `lib/labels.ts`) must never import `@prisma/client` values or `@/prisma/client` (types only).
- Place all limits, presets, and regex constants in `lib/*` modules — never hardcode them inside UI components.
- Socket.IO signals carry IDs only (`signal({ groupId, issueId, notify })`).
- Dark mode guard (`test/darkMode.test.ts`): no `bg-white`, `bg-black`, or `text-black`, and every `border`/`divide` class must specify a Radix theme color token (`border-[--gray-5]`, etc.).
- Existing unit tests and E2E tests must stay green; demo seed (`lib/demoSeed.ts`) uses relative imports only (no `@/` alias) so `tsx` can run `scripts/seed.mts`.
- Commit messages use lowercase conventional prefixes (`feat:`, `fix:`, `chore:`, `test:`).
- Windows PowerShell test/dev database uses Docker (`npm run db:up`), `TEST_DATABASE_URL` in `.env.test.local`.

## Review Focus

1. **Client bundle leak:** importing `MAX_LIMIT` from `lib/activity.ts` inside `"use client"` `ActivitySection.tsx` would pull Prisma into the browser bundle. [Task 1: keep limits in `lib/activityConstants.ts`.]
2. **Invalid or abusive emoji payloads:** with a full native emoji picker instead of a fixed whitelist, a crafted request could send arbitrary text, multiple emojis, or ZWJ sequences exceeding the column width. [Task 2: `isSingleEmoji` using `Intl.Segmenter` + `\p{Extended_Pictographic}`, `VarChar(32)`, `MAX_REACTIONS_PER_COMMENT = 20`.]
3. **Cross-group mention leak & edit re-ping:** mentioning a user outside the group must be silently ignored (no `CommentMention`, no `Notification`, no error), and editing a comment must not create a second notification or re-ping an already-mentioned user. [Task 5: outsider ignored, edit diff only notifies newly mentioned users.]
4. **IME & Escape collision in `@mention` popover:** pressing `Escape` while the mention popover is open must close the popover instead of canceling an open edit/reply form, and IME composition (`isComposing`) must not trigger submit/cancel/select. [Task 6: keyboard precedence test or verified handler + `react-markdown` `urlTransform` rejects `javascript:`/`data:` while allowing `mention:`.]
5. **Orphaned replies under activity pagination & cross-issue `parentId`:** paginating flat comments could show a reply without its parent, and passing a `parentId` from another issue/group (or from a reply itself) must fail cleanly. [Task 7: top-level-only pagination, `404` on foreign/missing `parentId`, `400` on nested reply `parentId`.]

---

## File Structure

| File | Action | Responsibility |
| --- | --- | --- |
| `.gitignore` | Modify | Ignore `.superpowers/`. |
| `lib/activityConstants.ts` | Create | Browser-safe `DEFAULT_ACTIVITY_LIMIT`, `MAX_ACTIVITY_LIMIT`, `MAX_REPLIES_PER_THREAD`. |
| `lib/reactions.ts` | Create | `QUICK_REACTIONS`, `MAX_REACTIONS_PER_COMMENT`, `MAX_REACTION_EMOJI_LENGTH`, `isSingleEmoji`, `ReactionSummary`. |
| `lib/mentions.ts` | Create | `MENTION_LINK_PREFIX`, `MAX_MENTIONS_PER_COMMENT`, `extractMentionUserIds`, `findMentionQuery`, `insertMention`, `mentionUrlTransform`. |
| `prisma/schema.prisma` | Modify | Add `CommentReaction`, `CommentMention`, `NotificationReason` + `Notification.reason`, `Comment.parentId` self-relation + indexes. |
| `lib/permissions.ts` | Modify | Add `canReactToComment`. |
| `lib/comments.ts` | Modify | Handle `parentId` validation, `CommentMention` sync/diff, and `NotificationReason` priority in transactions. |
| `lib/notifications.ts` | Modify | Accept `reason` + `mentionedIds` + `threadParticipantIds`; include `reason` in `NotificationDto`. |
| `lib/labels.ts` | Modify | Update `notificationText` for `MENTION` and `REPLY`. |
| `lib/activity.ts` | Modify | Paginate top-level comments only; attach `reactions`, `replies`, and `mentionNames` map (no emails). |
| `lib/demoSeed.ts` | Modify | Clean `commentReaction` before deleting; seed sample reactions, mention, and replies. |
| `app/validationSchema.ts` | Modify | Add `reactionSchema`; extend `commentSchema` with optional `parentId`. |
| `app/api/groups/[groupId]/members/[userId]/route.ts` | Modify | Reject NUL byte in `userId`. |
| `app/api/comments/[id]/reactions/route.ts` | Create | `POST` atomic toggle for a reaction (no notifications). |
| `app/api/issue/[id]/comments/route.ts` | Modify | Forward `parentId` to `createComment`. |
| `app/api/comments/[id]/route.ts` | Modify | Sync/diff `CommentMention` on `PATCH` and emit `notify` for newly mentioned users. |
| `app/globals.css` | Modify | Add `.emoji-font` utility for OS native emoji rendering. |
| `app/_components/TimeAgo.tsx` | Modify | Refresh relative label once per minute. |
| `app/_components/Markdown.tsx` | Modify | Allow `mention:` via `mentionUrlTransform`; render mention pills with resolved `mentionNames`. |
| `app/issues/_components/IssueForm.tsx` | Modify | Use `reread` instead of raw `invalidateQueries`. |
| `app/issues/[id]/page.tsx` | Modify | Pass `groupId={group.id}` to `ActivitySection`. |
| `app/issues/[id]/_activity/ReactionBar.tsx` | Create | Quick-react pills + `+` `frimousse` popover picker with optimistic toggle. |
| `app/issues/[id]/_activity/MentionPopover.tsx` | Create | Accessible member suggestion list for `@` triggers. |
| `app/issues/[id]/_activity/CommentForm.tsx` | Modify | Integrate `@mention` autocomplete; keep `Escape`/IME safety and reply placeholder/label. |
| `app/issues/[id]/_activity/CommentCard.tsx` | Modify | Render `ReactionBar`, `mentionNames`, `Reply` button, indented 1-level replies, and cascade count in delete dialog. |
| `app/issues/[id]/_activity/ActivitySection.tsx` | Modify | Use `MAX_ACTIVITY_LIMIT`, pass `groupId`, track `replyingToIds` + reply edits safely across `LiveRefresh`. |
| `e2e/collaboration.spec.ts` | Create | End-to-end tests for reaction toggle, `@mention`, and 1-level reply reload persistence. |

---

### Task 1: Cleanup deferred minors

**Files:**
- Modify: `.gitignore`
- Create: `lib/activityConstants.ts`
- Modify: `lib/activity.ts`
- Modify: `app/issues/[id]/_activity/ActivitySection.tsx`
- Modify: `app/issues/_components/IssueForm.tsx`
- Modify: `app/api/groups/[groupId]/members/[userId]/route.ts`
- Modify: `app/_components/TimeAgo.tsx`
- Test: `test/members.test.ts`

**Interfaces:**
- Produces in `lib/activityConstants.ts` (zero runtime imports):
  - `export const DEFAULT_ACTIVITY_LIMIT = 50`
  - `export const MAX_ACTIVITY_LIMIT = 500`
  - `export const MAX_REPLIES_PER_THREAD = 100`

- [ ] **Step 1: Write the failing test in `test/members.test.ts`**

Add a test asserting that `DELETE /api/groups/[groupId]/members/[userId]` with `userId: "abc\u0000def"` (as owner) returns `404` instead of `500` (check how existing tests in `test/members.test.ts` call `DELETE` and match their style).

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run test/members.test.ts`
Expected: FAIL (Postgres throws on NUL byte -> `500`).

- [ ] **Step 3: Apply the five small cleanups**
  - `.gitignore`: add `.superpowers/` at the bottom.
  - `lib/activityConstants.ts`: export the three constants above.
  - `lib/activity.ts`: import `DEFAULT_ACTIVITY_LIMIT` and `MAX_ACTIVITY_LIMIT` from `./activityConstants` instead of defining `DEFAULT_LIMIT` / `MAX_LIMIT`.
  - `app/issues/[id]/_activity/ActivitySection.tsx`: import `DEFAULT_ACTIVITY_LIMIT` and `MAX_ACTIVITY_LIMIT` from `@/lib/activityConstants` (Review Focus 1: never import from `@/lib/activity` at runtime).
  - `app/issues/_components/IssueForm.tsx`: replace `queryClient.invalidateQueries({ queryKey: ["activity", issue.id] })` with `reread(queryClient, ["activity", issue.id])` (import `reread` from `@/app/helper/reread`).
  - `app/api/groups/[groupId]/members/[userId]/route.ts`: reject `userId.includes("\u0000")` with `throw new AccessError(404, "Not found")` before querying `groupMember`.
  - `app/_components/TimeAgo.tsx`: add a `now` state updated via `setInterval` every `60_000` ms (with cleanup) so relative timestamps tick forward.

- [ ] **Step 4: Run tests, typecheck, and lint**

Run: `npx vitest run test/members.test.ts && npm run typecheck && npm run lint`
Expected: PASS, 0 errors.

- [ ] **Step 5: Commit**

```bash
git add .gitignore lib/activityConstants.ts lib/activity.ts app/issues/\[id\]/_activity/ActivitySection.tsx app/issues/_components/IssueForm.tsx app/api/groups/\[groupId\]/members/\[userId\]/route.ts app/_components/TimeAgo.tsx test/members.test.ts
git commit -m "chore: clean up activity constants, nul check, and time tick"
```

---

### Task 2: Reaction schema, helpers, and toggle API

**Files:**
- Create: `lib/reactions.ts`
- Modify: `prisma/schema.prisma` (new migration `comment_reactions`)
- Modify: `lib/permissions.ts`
- Modify: `lib/activity.ts`
- Modify: `lib/demoSeed.ts`
- Modify: `app/validationSchema.ts`
- Create: `app/api/comments/[id]/reactions/route.ts`
- Test: `test/reactionValidation.test.ts`, `test/reactions.test.ts`

**Interfaces:**
- Produces in `lib/reactions.ts` (zero imports):
  - `export const QUICK_REACTIONS = ["👍", "❤️", "🎉", "👀", "🚀", "😄"] as const`
  - `export const MAX_REACTIONS_PER_COMMENT = 20`
  - `export const MAX_REACTION_EMOJI_LENGTH = 32`
  - `export type ReactionSummary = { emoji: string; count: number; reactedByMe: boolean; names: string[] }`
  - `export function isSingleEmoji(value: string): boolean` — trims nothing (exact match), rejects empty or length > `MAX_REACTION_EMOJI_LENGTH` or NUL, uses `new Intl.Segmenter(undefined, { granularity: "grapheme" })` to verify exactly 1 grapheme segment and `/\p{Extended_Pictographic}/u.test(value)`.
- Produces in `lib/permissions.ts`:
  - `export function canReactToComment(_actor: Actor): boolean` (returns `true`).
- Produces in `app/validationSchema.ts`:
  - `export const reactionSchema = z.object({ emoji: z.string().refine(isSingleEmoji, "Invalid emoji") })`.
- Produces endpoint `POST /api/comments/[id]/reactions`:
  - Auth: `requireComment(id)` + `canReactToComment(actor)`.
  - Behavior (atomic toggle, **no notifications**): `deleteMany({ where: { commentId, userId, emoji } })`. If `count > 0`, return `{ reacted: false }`. Else count distinct emojis on that comment; if the emoji is not yet present and distinct count `>= MAX_REACTIONS_PER_COMMENT`, throw `AccessError(400, "Too many reactions on this comment")`. Then `create` (catching Prisma `P2002` as already reacted -> `{ reacted: true }`). Calls `signal({ groupId: issue.groupId, issueId: issue.id })` (no `notify`).
- Extends `ActivityItem` (`type: "comment"`) in `lib/activity.ts` with `reactions: ReactionSummary[]` (sorted by first appearance order, max 5 display names in `names` — never emails).
- `lib/demoSeed.ts`: delete `tx.commentReaction.deleteMany({ where: { userId: demo.id } })` before deleting comments/groups, and seed a few sample reactions on the first commented issues.

- [ ] **Step 1: Write failing unit & API tests**
  - `test/reactionValidation.test.ts`:
    - `isSingleEmoji` accepts `"👍"`, `"❤️"`, `"👍🏽"`, `"👨‍💻"`.
    - `isSingleEmoji` rejects `""`, `"abc"`, `"👍👍"`, `"👍 hi"`, `"<script>"`, `"a".repeat(40)`, `"\u0000"`. (Review Focus 2)
  - `test/reactions.test.ts` (using `resetDb`, `createUser`, `createGroup`, `createIssue`, `signInAs`, `call`, `runAfter`):
    - `member toggles a reaction on and off and creates no notification`: first POST returns `200 { reacted: true }`, `prisma.notification.count()` is `0`; `runAfter()` sends `changed` with `{ groupId, issueId }` and no `notified`. Second POST returns `200 { reacted: false }`.
    - `outsider gets 404` when reacting to a comment in another group.
    - `invalid emoji returns 400` (`"hello"`, `"👍👍"`).
    - `enforces MAX_REACTIONS_PER_COMMENT`: adding a 21st distinct emoji returns `400`, toggling an existing emoji still works. (Review Focus 2)
    - `parallel toggle of the same emoji does not 500`: `Promise.all` of two POSTs with the same emoji both return `200`.
    - `listActivity includes grouped reactions without emails`: asserts `count`, `reactedByMe`, and `names`, and no email field in the returned object.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run test/reactionValidation.test.ts test/reactions.test.ts`
Expected: FAIL (modules and table not found).

- [ ] **Step 3: Add `CommentReaction` to `prisma/schema.prisma` and migrate locally**

```prisma
model CommentReaction {
  commentId Int
  comment   Comment  @relation(fields: [commentId], references: [id], onDelete: Cascade)
  userId    String
  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  emoji     String   @db.VarChar(32)
  createdAt DateTime @default(now())

  @@id([commentId, userId, emoji])
  @@index([userId])
}
```
Add `reactions CommentReaction[]` to `Comment` and `User`.
Run: `npx prisma migrate dev --name comment_reactions` (against local dev DB; ensure `DATABASE_URL` points to `127.0.0.1:5433` first).

- [ ] **Step 4: Implement `lib/reactions.ts`, `canReactToComment`, `reactionSchema`, `POST /api/comments/[id]/reactions`, `listActivity` grouping, and `demoSeed.ts` cleanup**

Note: check `test/demoSeed.test.ts` stays green with the new reactions cleanup and sample data.

- [ ] **Step 5: Run tests, typecheck, and lint**

Run: `npx vitest run test/reactionValidation.test.ts test/reactions.test.ts test/activity.test.ts test/demoSeed.test.ts && npm run typecheck && npm run lint`
Expected: PASS, 0 errors.

- [ ] **Step 6: Commit**

```bash
git add prisma lib/reactions.ts lib/permissions.ts lib/activity.ts lib/demoSeed.ts app/validationSchema.ts app/api/comments/\[id\]/reactions/route.ts test/reactionValidation.test.ts test/reactions.test.ts
git commit -m "feat: add comment reactions schema, helpers, and toggle api"
```

---

### Task 3: Reaction UI with `frimousse` native emoji

**Files:**
- Modify: `package.json`, `package-lock.json` (install `frimousse`)
- Modify: `app/globals.css`
- Create: `app/issues/[id]/_activity/ReactionBar.tsx`
- Modify: `app/issues/[id]/_activity/CommentCard.tsx`
- Modify: `app/issues/[id]/_activity/ActivitySection.tsx` (pass `issueId` and `limit` or `onReact` callback)

**Interfaces:**
- Consumes: `QUICK_REACTIONS`, `type ReactionSummary` from `@/lib/reactions`.
- Produces `ReactionBar`:
  ```ts
  type Props = {
    commentId: number;
    reactions: ReactionSummary[];
    onToggle: (emoji: string) => Promise<void>;
  };
  ```

- [ ] **Step 1: Install `frimousse`**

Run: `npm install frimousse`
Expected: installed cleanly with React 19 peer deps (if peer warning appears, check `frimousse` version supports React 19 before continuing).

- [ ] **Step 2: Add native emoji font utility in `app/globals.css`**

Add `.emoji-font { font-family: "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif; }` inside `@layer utilities`.

- [ ] **Step 3: Implement `ReactionBar.tsx`**
  - Render one pill `<Button>` per reaction with `count > 0` (`variant={r.reactedByMe ? "soft" : "outline"}`, accent color when `reactedByMe`, `title` listing `r.names.join(", ")`, `aria-pressed={r.reactedByMe}`, `aria-label={`${r.emoji} ${r.count}`}`, emoji inside `<span className="emoji-font">`).
  - Render a `+` trigger button (`aria-label="Add reaction"`) opening a Radix `Popover.Root`:
    - Top row: buttons for each emoji in `QUICK_REACTIONS`.
    - Below: `frimousse` `EmojiPicker.Root` (`EmojiPicker.Search`, `EmojiPicker.Viewport`, `EmojiPicker.Loading`, `EmojiPicker.Empty`, `EmojiPicker.List`) styled with Radix CSS variables (`--gray-*`, `--accent-*`, `--color-panel-solid`, no fixed white/black colors and explicit border color tokens so `test/darkMode.test.ts` passes).
  - Track in-flight emojis in a `Set<string>` ref so quick double-clicks on the same emoji are ignored until the request settles.

- [ ] **Step 4: Wire optimistic toggle in `ActivitySection.tsx` & render in `CommentCard.tsx`**
  - On toggle, optimistically update `reactions` in the TanStack Query cache for `["activity", issueId, limit]`, call `POST /api/comments/${commentId}/reactions`, show toast & rollback on error, then `reload()`.
  - Render `<ReactionBar />` under `<Markdown>` in `CommentCard.tsx` (hidden only when `isEditing`).

- [ ] **Step 5: Verify dark mode guard, unit tests, typecheck, lint, and build**

Run: `npx vitest run test/darkMode.test.ts && npm run typecheck && npm run lint && npm run build`
Expected: PASS, 0 errors (confirms `frimousse` compiles cleanly with Next 16 + React 19).

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json app/globals.css app/issues/\[id\]/_activity/ReactionBar.tsx app/issues/\[id\]/_activity/CommentCard.tsx app/issues/\[id\]/_activity/ActivitySection.tsx
git commit -m "feat: add native emoji reaction bar with frimousse"
```

---

### Task 4: `@mention` helpers, schema, and Markdown rendering

**Files:**
- Create: `lib/mentions.ts`
- Modify: `prisma/schema.prisma` (new migration `comment_mentions`)
- Modify: `app/_components/Markdown.tsx`
- Test: `test/mentions.test.ts`

**Interfaces:**
- Produces in `lib/mentions.ts` (zero imports):
  - `export const MENTION_LINK_PREFIX = "mention:"`
  - `export const MAX_MENTIONS_PER_COMMENT = 20`
  - `export function extractMentionUserIds(markdown: string): string[]` — strips fenced code blocks (```` ```...``` ````) and inline code (`` `...` ``), parses `[label](mention:<id>)` (matching `@[label](mention:<id>)`), skips blank or NUL ids, deduplicates, and caps at `MAX_MENTIONS_PER_COMMENT`.
  - `export function formatMention(name: string, userId: string): string` — returns `@[${safeName}](mention:${userId})` (escaping `[` and `]` inside `name`).
  - `export function findMentionQuery(text: string, cursor: number): { start: number; query: string } | null` — finds an `@query` immediately before `cursor` (preceded by start-of-string or whitespace, no newline/whitespace inside `query`).
  - `export function insertMention(text: string, start: number, cursor: number, name: string, userId: string): { value: string; cursor: number }` — replaces `[start, cursor)` with `${formatMention(name, userId)} ` and returns the new cursor position after the trailing space.
  - `export function mentionUrlTransform(url: string): string` — allows URLs starting with `MENTION_LINK_PREFIX` (with no whitespace/NUL); delegates all other URLs to `defaultUrlTransform` logic (http, https, mailto, tel, relative paths; rejects `javascript:`, `data:`, `vbscript:`).
- Produces in `app/_components/Markdown.tsx`:
  - `const Markdown = ({ children, mentionNames }: { children: string; mentionNames?: Record<string, string> }) => ...`
  - Passes `urlTransform={mentionUrlTransform}` to `<ReactMarkdown>`.
  - In `components.a`: if `href?.startsWith(MENTION_LINK_PREFIX)`, extracts `id = href.slice(MENTION_LINK_PREFIX.length)` and renders `<span className="rounded bg-[--accent-a3] px-1 font-medium text-[--accent-11]">@{mentionNames?.[id] ?? String(children).replace(/^@/, "")}</span>` (never a clickable external link). Otherwise renders the existing `<a target="_blank" rel="noopener noreferrer">`.

- [ ] **Step 1: Write failing tests in `test/mentions.test.ts`**
  - `extractMentionUserIds` extracts unique ids from `@[Mai Tran](mention:u1) and @[Long](mention:u2)` and ignores duplicates.
  - `extractMentionUserIds` ignores mentions inside `` `@[Fake](mention:u3)` `` and fenced ```` ```\n@[Fake](mention:u4)\n``` ````.
  - `extractMentionUserIds` caps at `MAX_MENTIONS_PER_COMMENT` (20).
  - `findMentionQuery` matches `"hi @ma"` at cursor 6 -> `{ start: 3, query: "ma" }`; returns `null` for `"a@b.com"` (no whitespace before `@`) and `"hi @a b"` at cursor 7.
  - `insertMention` replaces `@ma` with `@[Mai Tran](mention:u1) ` and places cursor right after the trailing space; escapes `[` and `]` in names.
  - `mentionUrlTransform` keeps `"mention:u1"`, keeps `"https://example.com"`, and returns `""` for `"javascript:alert(1)"` and `"data:text/html,<script>"`. (Review Focus 4)

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run test/mentions.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Update `prisma/schema.prisma` and migrate locally**

```prisma
enum NotificationReason {
  ACTIVITY
  MENTION
  REPLY
}

model CommentMention {
  commentId Int
  comment   Comment @relation(fields: [commentId], references: [id], onDelete: Cascade)
  userId    String
  user      User    @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@id([commentId, userId])
  @@index([userId])
}
```
Add `mentions CommentMention[]` on `Comment` and `User`, and `reason NotificationReason @default(ACTIVITY)` on `Notification`.
Run: `npx prisma migrate dev --name comment_mentions`

- [ ] **Step 4: Implement `lib/mentions.ts` and update `app/_components/Markdown.tsx`**

Note: import `defaultUrlTransform` from `react-markdown` inside `Markdown.tsx` and compose it with `MENTION_LINK_PREFIX` (or pass `(url) => url.startsWith(MENTION_LINK_PREFIX) ? url : defaultUrlTransform(url)` inside `Markdown.tsx` after testing `mentionUrlTransform` directly in `lib/mentions.ts` without importing `react-markdown` into `lib/`).

- [ ] **Step 5: Run tests, typecheck, and lint**

Run: `npx vitest run test/mentions.test.ts test/darkMode.test.ts && npm run typecheck && npm run lint`
Expected: PASS, 0 errors.

- [ ] **Step 6: Commit**

```bash
git add prisma lib/mentions.ts app/_components/Markdown.tsx test/mentions.test.ts
git commit -m "feat: add mention parser, schema, and markdown pill rendering"
```

---

### Task 5: `@mention` backend (notifications, edit diff, resolved names)

**Files:**
- Modify: `lib/notifications.ts`
- Modify: `lib/labels.ts`
- Modify: `lib/comments.ts`
- Modify: `lib/activity.ts`
- Modify: `app/api/comments/[id]/route.ts`
- Modify: `lib/demoSeed.ts`
- Test: `test/mentionNotifications.test.ts`

**Interfaces:**
- Extends `NotificationDto` (`kind: "COMMENT"`) in `lib/notifications.ts`:
  - `| { kind: "COMMENT"; reason: NotificationReason }`
- Extends `notifyInvolved` in `lib/notifications.ts`:
  - Adds optional `mentionedIds?: string[]` and `threadParticipantIds?: string[]`.
  - Computes a single `Map<string, NotificationReason>` per recipient with priority `MENTION` > `REPLY` > `ACTIVITY`, excluding `actorId`, filtered to current `GroupMember`s, creating one row per recipient with its winning `reason`.
- Extends `ActivityItem` (`type: "comment"`) in `lib/activity.ts`:
  - Adds `mentionNames: Record<string, string>` mapping referenced mention `userId`s (fetched in one batched `prisma.user.findMany` alongside `assigneeIds`) to `nameOf(user)`.
- Exports `syncCommentMentionsOnEdit` (or helper inside `lib/comments.ts`):
  - Runs in a transaction: locks issue, checks comment still exists, extracts candidate ids from new `body`, filters to current `GroupMember`s of `issue.groupId`, computes `removed` / `added` against existing `CommentMention` rows, deletes removed, creates added.
  - For `added` (excluding `actorId`): looks up existing `Notification` rows for `(commentId, recipientId)`. Creates new `Notification` rows (`reason: "MENTION"`) only for users without one (returning them as `recipients` for realtime `notify`). For users who already have an **unread** row for that comment with a lower reason, updates its `reason` to `"MENTION"` (no duplicate row, no re-ping of already-mentioned users).
- Updates `notificationText` in `lib/labels.ts`:
  - `reason === "MENTION"` -> `` `${n.actorName} mentioned you in ${title}` ``
  - `reason === "REPLY"` -> `` `${n.actorName} replied in ${title}` ``
  - else -> `` `${n.actorName} commented on ${title}` ``

- [ ] **Step 1: Write failing tests in `test/mentionNotifications.test.ts`**
  - `mentioning a group member creates CommentMention and one MENTION notification`: even when the member is also the issue author (`involved`), only 1 notification exists and its `reason` is `"MENTION"`.
  - `mentioning an outsider is silently ignored`: returns `201`, creates no `CommentMention` and no `Notification` for the outsider. (Review Focus 3)
  - `self-mention creates no notification` (`authorId === mentionedId`).
  - `editing a comment notifies only newly added mentions and never re-pings existing ones`: first edit adding user B notifies B; second edit keeping B and adding C notifies only C and keeps 1 row for B. (Review Focus 3)
  - `editing a comment to remove a mention deletes its CommentMention row`.
  - `listActivity returns updated mentionNames after a user renames`.
  - `notificationText formats MENTION, REPLY, and ACTIVITY`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run test/mentionNotifications.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `notifyInvolved`, `notificationText`, `createComment` mention saving, `PATCH /api/comments/[id]` diff + `signal({ notify })`, `listActivity` `mentionNames`, and seed 1 mention comment in `lib/demoSeed.ts`**

- [ ] **Step 4: Run tests, typecheck, and lint**

Run: `npx vitest run test/mentionNotifications.test.ts test/comments.test.ts test/noti.test.ts test/activity.test.ts test/demoSeed.test.ts && npm run typecheck && npm run lint`
Expected: PASS, 0 errors.

- [ ] **Step 5: Commit**

```bash
git add lib/notifications.ts lib/labels.ts lib/comments.ts lib/activity.ts lib/demoSeed.ts app/api/comments/\[id\]/route.ts test/mentionNotifications.test.ts
git commit -m "feat: persist mentions, send mention notifications, and resolve names"
```

---

### Task 6: `@mention` autocomplete UI

**Files:**
- Create: `app/issues/[id]/_activity/MentionPopover.tsx`
- Modify: `app/issues/[id]/page.tsx`
- Modify: `app/issues/[id]/_activity/CommentForm.tsx`
- Modify: `app/issues/[id]/_activity/CommentCard.tsx`
- Modify: `app/issues/[id]/_activity/ActivitySection.tsx`

**Interfaces:**
- Consumes: `findMentionQuery`, `insertMention` from `@/lib/mentions`; `MemberDto` from `@/lib/groups`; query key `["members", groupId]` (already fetched by `AssignSelect.tsx`).
- Produces `MentionPopover`:
  ```ts
  type Props = {
    members: MemberDto[];
    activeIndex: number;
    onSelect: (member: MemberDto) => void;
  };
  ```
- Extends `CommentForm` props with optional `groupId?: number`, `placeholder?: string`, `ariaLabel?: string`.

- [ ] **Step 1: Implement `MentionPopover.tsx`**
  - Renders a positioned dropdown panel (`role="listbox"`) with `UserAvatar` and `member.name ?? member.email` (never exposing email when `name` is present), highlighting `activeIndex` with `bg-[--accent-a3]`, border `border-[--gray-6]`, background `bg-[--color-panel-solid]`.
  - Uses `onMouseDown={(e) => e.preventDefault()}` on items so clicking doesn't steal focus before `onSelect` inserts the mention.

- [ ] **Step 2: Wire `@mention` autocomplete into `CommentForm.tsx`**
  - Fetch/read members via `useQuery<MemberDto[]>({ queryKey: ["members", groupId], enabled: !!groupId, ... })` (shares cache with `AssignSelect`).
  - Filter members by `query` (case-insensitive substring match on `name`).
  - On `onKeyDown` (when `!event.nativeEvent.isComposing`):
    - If mention popover is open and has matches: `ArrowDown` / `ArrowUp` move `activeIndex`, `Enter` / `Tab` calls `insertMention` and restores cursor via `requestAnimationFrame(() => setSelectionRange(...))`, and **`Escape` closes only the popover (`event.stopPropagation()`) without calling `onCancel`** (Review Focus 4).
    - Otherwise existing `Escape` -> `onCancel?.()` behavior stays unchanged.

- [ ] **Step 3: Pass `groupId` from `app/issues/[id]/page.tsx` -> `ActivitySection.tsx` -> `CommentCard.tsx` -> `CommentForm.tsx`, and pass `mentionNames={comment.mentionNames}` to `<Markdown>` in `CommentCard.tsx`**

- [ ] **Step 4: Run dark mode test, typecheck, lint, and build**

Run: `npx vitest run test/darkMode.test.ts && npm run typecheck && npm run lint && npm run build`
Expected: PASS, 0 errors.

- [ ] **Step 5: Commit**

```bash
git add app/issues/\[id\]/page.tsx app/issues/\[id\]/_activity/MentionPopover.tsx app/issues/\[id\]/_activity/CommentForm.tsx app/issues/\[id\]/_activity/CommentCard.tsx app/issues/\[id\]/_activity/ActivitySection.tsx
git commit -m "feat: add mention autocomplete popover to comment forms"
```

---

### Task 7: 1-level threaded replies (schema, backend, pagination)

**Files:**
- Modify: `prisma/schema.prisma` (new migration `comment_replies`)
- Modify: `app/validationSchema.ts`
- Modify: `lib/comments.ts`
- Modify: `lib/activity.ts`
- Modify: `app/api/issue/[id]/comments/route.ts`
- Modify: `lib/demoSeed.ts`
- Test: `test/replies.test.ts`

**Interfaces:**
- Extends `commentSchema` in `app/validationSchema.ts`:
  - `parentId: z.number().int().positive().max(MAX_ID).optional()`
- Extends `createComment` in `lib/comments.ts`:
  - Accepts optional `parentId?: number`.
  - After `lockIssue(tx, issueId)`, if `parentId` is set:
    - Looks up `parent = await tx.comment.findUnique({ where: { id: parentId } })`.
    - If `!parent || parent.issueId !== issueId`: `throw new AccessError(404, "Not found")`.
    - If `parent.parentId !== null`: `throw new AccessError(400, "Replies can't be nested more than one level")`.
    - Counts existing replies for `parentId`; if `>= MAX_REPLIES_PER_THREAD`, `throw new AccessError(400, "This thread has reached the reply limit")`.
    - Collects `threadParticipantIds = [parent.authorId, ...existingReplyAuthorIds]` and passes it into `notifyInvolved` (priority `MENTION` > `REPLY` > `ACTIVITY`).
- Produces `ReplyItem` in `lib/activity.ts`:
  - Same shape as `ActivityItem` (`type: "comment"`) minus nested `replies`, and `ActivityItem` (`type: "comment"`) gains `replies: ReplyItem[]`.
  - `listActivity` paginates **top-level only**: `comment.findMany({ where: { issueId, parentId: null }, ... })` + `issueChange.findMany({ where: { issueId }, ... })`. Then loads all replies for `topCommentIds` ordered by `[{ createdAt: "asc" }, { id: "asc" }]`, including `author`, `reactions`, and resolving `mentionNames` across both top-level comments and replies in one batched query.

- [ ] **Step 1: Write failing tests in `test/replies.test.ts`**
  - `creates a 1-level reply and notifies root author and thread participants with REPLY` (and `@mention` in a reply keeps `MENTION`).
  - `refuses parentId from another issue or group with 404`. (Review Focus 5)
  - `refuses replying to a reply with 400`. (Review Focus 5)
  - `paginates top-level comments only so replies never orphan`: seed 1 old root comment with 2 recent replies and 2 newer root comments; call `listActivity({ limit: 2 })`; assert only the 2 newer root comments are shown (no orphaned reply). Calling with `limit: 3` returns the old root comment with both replies sorted oldest-first. (Review Focus 5)
  - `deleting a root comment cascades its replies, reactions, and mentions`.
  - `enforces MAX_REPLIES_PER_THREAD`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run test/replies.test.ts`
Expected: FAIL.

- [ ] **Step 3: Update `prisma/schema.prisma` and migrate locally**

Add to `Comment`:
```prisma
parentId Int?
parent   Comment?  @relation("CommentReplies", fields: [parentId], references: [id], onDelete: Cascade)
replies  Comment[] @relation("CommentReplies")

@@index([issueId, parentId, createdAt])
@@index([parentId, createdAt])
```
Run: `npx prisma migrate dev --name comment_replies`

- [ ] **Step 4: Implement `commentSchema.parentId`, `createComment` reply checks & notifications, `POST /api/issue/[id]/comments` forwarding, `listActivity` top-level pagination + replies attachment, and seed 2 sample replies in `lib/demoSeed.ts`**

- [ ] **Step 5: Run tests, typecheck, and lint**

Run: `npx vitest run test/replies.test.ts test/comments.test.ts test/activity.test.ts test/mentionNotifications.test.ts test/demoSeed.test.ts && npm run typecheck && npm run lint`
Expected: PASS, 0 errors.

- [ ] **Step 6: Commit**

```bash
git add prisma app/validationSchema.ts lib/comments.ts lib/activity.ts lib/demoSeed.ts app/api/issue/\[id\]/comments/route.ts test/replies.test.ts
git commit -m "feat: add 1-level threaded replies with top-level pagination"
```

---

### Task 8: Threaded replies UI and E2E verification

**Files:**
- Modify: `app/issues/[id]/_activity/CommentCard.tsx`
- Modify: `app/issues/[id]/_activity/ActivitySection.tsx`
- Create: `e2e/collaboration.spec.ts`

**Interfaces:**
- Consumes: `replies: ReplyItem[]` on `ActivityItem` (`type: "comment"`), `POST /api/issue/[id]/comments` with `{ body, parentId }`, `CommentForm` (`groupId`, `placeholder`, `ariaLabel`), `ReactionBar`.

- [ ] **Step 1: Update `CommentCard.tsx` and `ActivitySection.tsx`**
  - Root comments show a `Reply` button (`aria-label={`Reply to comment by ${name}`}`).
  - Replies render underneath in an indented `<ol className="ml-6 space-y-2 border-l-2 border-[--gray-5] pl-3">`, reusing `CommentCard` logic (with `isReply` prop so replies have no `Reply` button, and edit/delete/reactions work identically).
  - Deleting a root comment with `replies.length > 0` updates `ConfirmDialog` `description` to `` `This will also delete ${n} ${n === 1 ? "reply" : "replies"}. This can't be undone.` ``.
  - Track `replyingToIds: number[]` in `ActivitySection.tsx` so an open reply box stays mounted during `LiveRefresh` refetches; if a reply itself is being edited and gets pushed out/deleted, keep it mounted just like root comments (`editing` holds `ReplyItem | Comment`).
  - Pass `groupId` to reply and edit `CommentForm`s so `@mention` autocomplete works everywhere.

- [ ] **Step 2: Write E2E tests in `e2e/collaboration.spec.ts`** (using `signInAsDemo`, `openDemoGroup`, `createIssue`, `uniqueTitle` from `e2e/helpers.ts`; each test creates its own issue):
  - `reacting to a comment toggles count and survives reload` (using a quick-react button and verifying `aria-pressed="true"` after reload).
  - `mentioning a teammate renders a styled mention pill and survives reload` (type `@Mai`, press Enter, submit, verify `@Mai Tran` is visible as non-link text after reload).
  - `replying to a comment nests it under the root and survives reload` (post root comment, click Reply, submit reply, reload, verify reply appears inside root comment's thread).

- [ ] **Step 3: Run full verification suite**

Run: `npm run lint && npm run typecheck && npm test && npm run e2e`
Expected: all lint, typecheck, unit/DB tests, production build, and Playwright E2E tests pass.

- [ ] **Step 4: Commit**

```bash
git add app/issues/\[id\]/_activity/CommentCard.tsx app/issues/\[id\]/_activity/ActivitySection.tsx e2e/collaboration.spec.ts
git commit -m "feat: add threaded replies ui and collaboration e2e tests"
```

---

## Self-Review

- **Scope coverage:** Task 1 covers the five cleanup minors (`MAX_LIMIT`, `.superpowers/`, `IssueForm` `reread`, DELETE member NUL, `TimeAgo` tick). Tasks 2–3 cover Reactions (`frimousse` native emoji, no notifications). Tasks 4–6 cover `@mention` (stored by `userId`, outsider filtered, edit diff, autocomplete, IME/Escape safety, `urlTransform`). Tasks 7–8 cover 1-level Replies (top-level pagination, cross-issue/nesting checks, cascade delete copy, `LiveRefresh` draft safety, E2E).
- **Constants & client/server split:** `lib/activityConstants.ts`, `lib/reactions.ts`, `lib/mentions.ts` contain zero Prisma/server imports.
- **Type consistency:** `ReactionSummary`, `MENTION_LINK_PREFIX`, `DEFAULT_ACTIVITY_LIMIT`/`MAX_ACTIVITY_LIMIT`/`MAX_REPLIES_PER_THREAD`, `NotificationReason`, `ReplyItem`, and `CommentForm` props match across all tasks.
- **Review Focus:** all five lines map to explicit tests/checks in Tasks 1, 2, 4, 5, 6, and 7.
