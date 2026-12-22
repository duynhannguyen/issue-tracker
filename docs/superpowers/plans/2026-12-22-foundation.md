# Plan phần 1: Nền tảng

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Issue Tracker có group nhiều thành viên, lời mời qua email và phân quyền ở server, và mọi luồng issue chạy trọn vẹn trên Next 16.

**Architecture:** Quy tắc quyền là các hàm thuần trong `lib/permissions.ts`. `lib/access.ts` đọc session, tìm tư cách thành viên và là cổng duy nhất mà mọi page và API đi qua. Group nằm trong đường dẫn thay cho `?group=`.

**Tech Stack:** Next 16, React 19, Radix Themes 3, NextAuth 4, Prisma 5 với Postgres, zod 3, React Query 5, Vitest 5, Docker (Postgres trên máy).

**Spec:** `docs/superpowers/specs/2026-12-22-foundation-design.md`

## Global Constraints

- Node ≥ 20.9. Giữ: `next-auth` 4, `prisma` và `@prisma/client` 5, `tailwindcss` 3, `zod` 3. `nodemailer` phải là `^7.0.7`.
- Mọi việc nằm trên nhánh `feat/foundation`. Không merge, không push, không chạm database production khi chủ dự án chưa đồng ý.
- **Không chạy lệnh Prisma nào kết nối tới `DATABASE_URL` trong `.env`**: nó trỏ tới Neon. `prisma generate` và lệnh `migrate diff` trong Task 3 không kết nối tới đó. Dev dùng `.env.development.local`, test dùng `.env.test.local`. Không in giá trị trong `.env`.
- Lỗi API luôn có dạng `{ error: string }`. Chưa đăng nhập: 401. Người ngoài group, id sai dạng hoặc không tồn tại: 404. Thành viên thiếu quyền: 403.
- Mọi page và API lấy quyền qua `lib/access.ts`. Không viết lại quy tắc quyền ở nơi khác.
- Chữ trên giao diện là tiếng Anh. Dùng component Radix Themes. Nút là `<button>`, có nhãn, dùng được bằng bàn phím.
- Mọi thao tác ghi trên giao diện: khoá nút khi đang chạy, rồi toast thành công hoặc lỗi cụ thể.
- Lời mời: hạn 7 ngày, chờ 60 giây trước khi gửi lại, tối đa 20 lời mời đang chờ mỗi group.
- Commit kết thúc bằng `Co-Authored-By: Claude Code <noreply@anthropic.com>`.

## Review Focus

1. Người đã bị xoá khỏi group mở lại link mời cũ: họ không được vào lại group. (Task 7)
2. URL danh sách có giá trị lạ, ví dụ `?page=-1`, `?status=A&status=B`, hoặc trang cuối vừa hết issue: trang vẫn mở, dùng giá trị hợp lệ gần nhất. (Task 8)
3. Tiêu đề, mô tả hoặc tên group chỉ có dấu cách: API trả 400. (Task 5, 6)
4. Id như `12abc` hoặc `99999999999`: 404, không phải 500 và không mở nhầm issue 12. Body không phải JSON: 400. (Task 4)
5. Cookie còn hạn nhưng user không còn trong database (ví dụ sau khi đổi database): người dùng về trang đăng nhập, không bị chuyển hướng vòng lặp. (Task 4)

## Bản đồ file

| File | Trách nhiệm |
|---|---|
| `lib/permissions.ts` | Quy tắc quyền thuần |
| `lib/access.ts` | Session, tư cách thành viên, lỗi, bọc route |
| `lib/invitations.ts` | Quy tắc lời mời thuần: hạn, trạng thái hiển thị, che email |
| `lib/invitationEmail.tsx` | Dựng và gửi email mời |
| `lib/issueQuery.ts` | Đọc và tạo query của danh sách issue |
| `app/helper/apiErrorMessage.ts` | Lấy câu lỗi từ axios error |
| `app/_components/ConfirmDialog.tsx` | Hộp xác nhận dùng chung |
| `app/dashboard/groups/[groupId]/**` | Trang của một group: Issues, New, Members |
| `app/invite/[id]/**` | Trang trả lời lời mời |
| `test/**` | Database test, session giả, hàm gọi route |

---

### Task 1: Nhánh làm việc và secret

**Files:** Create `.env.example`. Remove from git: `.env`.

- [ ] **Step 1:** `git switch -c feat/foundation`. Commit hai tài liệu trong `docs/superpowers/` với message `docs: add foundation design and plan`.
- [ ] **Step 2:** Tạo `.env.example` có đúng các tên biến sau, giá trị trống, trừ các URL localhost: `NEXTAUTH_URL=http://localhost:3000`, `NEXTAUTH_SECRET=`, `GOOGLE_CLIENT_ID=`, `GOOGLE_CLIENT_SECRET=`, `DATABASE_URL=`, `DIRECT_URL=`, `NEXT_PUBLIC_URL=http://localhost:3000`, `NEXT_PUBLIC_SOCKET_URL=http://localhost:3001`, `SMTP_EMAIL=`, `SMTP_PASSWORD=`.
- [ ] **Step 3:** `git rm --cached .env`. `.gitignore` đã có `.env`, nên không cần đổi.
- [ ] **Step 4:** Chạy `git ls-files | grep env` → chỉ còn `.env.example`. Chạy `ls .env` → file vẫn ở trên máy.
- [ ] **Step 5:** Commit `chore: stop tracking .env`.

---

### Task 2: Nâng cấp thư viện

**Files:** Modify `package.json`, `next.config.js`, `tsconfig.json`, `app/globals.css`, `app/_components/IssueStatusBadge.tsx`, `app/NavBar.tsx`, `app/_components/InvitedDialog.tsx`, `app/dashboard/_components/GroupDialog.tsx`, `app/issues/_components/IssueForm.tsx`, `app/issues/new/page.tsx`, `app/issues/edit/[id]/page.tsx`, `app/issues/[id]/page.tsx`, `app/issues/list/page.tsx`, các route có `params`. Rename `middleware.ts` → `proxy.ts`. Create `eslint.config.mjs`, `app/issues/_components/IssueFormLoader.tsx`. Delete `.eslintrc.json`.

**Interfaces:**
- Produces: `IssueFormLoader` (default export, client component): nhận cùng props với `IssueForm`, nạp nó bằng `next/dynamic` với `ssr: false`, hiện `IssueFormSkeleton` khi chờ.
- Produces: script `lint` = `eslint .`, `typecheck` = `tsc --noEmit`.

- [ ] **Step 1:** `npm install`, rồi cài:

```bash
npm install next@16 react@19 react-dom@19 @radix-ui/themes@3 @tanstack/react-query@5 recharts@3 react-markdown@10 react-hook-form@7 nodemailer@^7.0.7 next-auth@^4.24.15 prisma@^5.22.0 @prisma/client@^5.22.0 @radix-ui/react-icons@latest
npm install -D @types/react@19 @types/react-dom@19 @types/node@22 @types/nodemailer@7 typescript@5 eslint@9 eslint-config-next@16
npm uninstall delay
```

Không dùng `--force` hay `--legacy-peer-deps`. Nếu có xung đột, nâng gói gây xung đột lên bản hỗ trợ React 19. Gói `types` và công cụ lint chuyển hẳn sang `devDependencies`.

- [ ] **Step 2:** Chạy `npx @next/codemod@canary next-async-request-api .`, rồi đọc lại diff. Mọi `params` và `searchParams` phải là Promise và được `await`.
- [ ] **Step 3:** Sửa các điểm trong mục 5 của spec:
  - `proxy.ts`: giữ `matcher` và `withAuth`, bỏ khoá `newUser` vì `withAuth` không dùng nó.
  - Hai trang tạo và sửa issue dùng `IssueFormLoader`.
  - `JSX.Element` → `React.JSX.Element` (2 file).
  - `TextField.Input` → `TextField.Root` nhận thẳng props (4 chỗ, 3 file).
  - `globals.css`: bỏ khối `:root`, khối `prefers-color-scheme` và quy tắc `body`. Giữ `@layer utilities`.
  - `next.config.js`: `images.remotePatterns` cho `https://lh3.googleusercontent.com`; bỏ `experimental`.
- [ ] **Step 4:** Tạo `eslint.config.mjs` từ `eslint-config-next/core-web-vitals`, bỏ qua `.next/**`. Sửa lỗi lint trong code, không tắt quy tắc. Riêng `SocketProvider`: bỏ state `socketState`, đưa thẳng `socket` vào context.
- [ ] **Step 5:** Chạy `npm run typecheck && npm run lint && npm run build`. Expected: cả ba thoát với mã 0.
- [ ] **Step 6:** `npm run dev`, rồi `curl -s -o /dev/null -w "%{http_code} %{redirect_url}" localhost:3000/dashboard/groups` → `307` và URL bắt đầu bằng `http://localhost:3000/?callbackUrl=`. Nếu không chuyển hướng, thay `withAuth` bằng hàm `proxy(request)` dùng `getToken` từ `next-auth/jwt`. Mở `/`: nền trắng, có nút đăng nhập.
- [ ] **Step 7:** Commit `chore: upgrade to Next 16, React 19 and Radix Themes 3`.

---

### Task 3: Database và bộ test

**Files:**
- Create: `docker-compose.yml`, `.env.development.local`, `.env.test.local` (hai file này bị gitignore), `vitest.config.mts`, `test/testDatabase.ts`, `test/globalSetup.ts`, `test/setup.ts`, `test/helpers.ts`, `scripts/dev-login.mjs`, `prisma/migrations/20261222100000_foundation/migration.sql`, `prisma/migrations/20261222100100_backfill_group_members/migration.sql`
- Modify: `prisma/schema.prisma`, `prisma/client.ts` (bỏ `log: ["query"]`), `package.json`
- Test: `test/testDatabase.test.ts`, `test/backfill.test.ts`

**Interfaces — Produces:**

```ts
// test/helpers.ts
export function resetDb(): Promise<void>;
export function createUser(name: string): Promise<User>;                                  // email `${name}@test.dev`
export function createGroup(owner: User, members?: User[]): Promise<Group>;               // có cả GroupMember
export function createIssue(o: { group: Group; author: User; assignee?: User; title?: string }): Promise<Issue>;
export function signInAs(user: User | null): void;                                        // giá trị trả về của getServerSession giả
export function call(handler: Function, o?: { params?: Record<string, string>; body?: unknown; rawBody?: string }): Promise<{ status: number; json: any }>;
```

- [ ] **Step 1: Database trên máy.** `docker-compose.yml`: service `db`, `postgres:16-alpine`, cổng `5433:5432`, mật khẩu `postgres`, volume có tên, healthcheck `pg_isready`. Cả hai file env chỉ dùng host `localhost:5433`:
  - `.env.development.local`: `DATABASE_URL` và `DIRECT_URL` = `postgresql://postgres:postgres@localhost:5433/issue_tracker`
  - `.env.test.local`: `TEST_DATABASE_URL` = cùng địa chỉ, database `issue_tracker_test`

  Script trong `package.json`:

```json
"db:up": "docker compose up -d --wait",
"db:deploy": "node --env-file=.env.development.local node_modules/prisma/build/index.js migrate deploy",
"db:login": "node --env-file=.env --env-file=.env.development.local scripts/dev-login.mjs",
"test": "vitest run"
```

  Docker Desktop phải đang chạy. Nếu không, dừng lại và báo chủ dự án.

- [ ] **Step 2: Schema.** Thêm `GroupRole`, `GroupMember`, `InvitationStatus`, `Invitation` đúng như mục 6 của spec. `GroupMember` cascade theo `Group` và `User`; `Invitation` cascade theo `Group` và người mời. Thêm `@@index([userId])` cho `GroupMember`. Tên quan hệ: `Group.members`, `Group.invitations`, `User.memberships`, `User.sentInvitations`. Bỏ `InvitationToGroup`, `SenderAndReceiver`, enum cũ và hai trường `sender`, `receiver` trên `User`. Đổi `Issue.groupId` thành `Int`, `IssueNoti.idOfIssue` thêm `onDelete: Cascade`, `Group` thêm `@@unique([creatorId, name])`.

- [ ] **Step 3: Migration.** Không dùng `prisma migrate dev`: nó từ chối chạy khi không có terminal tương tác, và có thể đề nghị xoá database.

```bash
npm run db:up
docker compose exec -T db createdb -U postgres issue_tracker_shadow
SHADOW=postgresql://postgres:postgres@localhost:5433/issue_tracker_shadow
npx prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --shadow-database-url $SHADOW --script > foundation.sql
mkdir prisma/migrations/20261222100000_foundation && mv foundation.sql prisma/migrations/20261222100000_foundation/migration.sql
```

  Thêm vào đầu file đó, vì database cũ có thể đã nhận các bảng này qua `db push`:

```sql
DROP TABLE IF EXISTS "InvitationToGroup", "SenderAndReceiver";
DROP TYPE IF EXISTS "InvitationStatus";
```

  File backfill có đúng một câu lệnh:

```sql
INSERT INTO "GroupMember" ("groupId", "userId", "role")
SELECT DISTINCT ON (m."groupId", m."userId") m."groupId", m."userId", m."role"
FROM (
  SELECT "id" AS "groupId", "creatorId" AS "userId", 'OWNER'::"GroupRole" AS "role", 0 AS rank FROM "Group"
  UNION ALL
  SELECT "groupId", "authorId", 'MEMBER'::"GroupRole", 1 FROM "Issue"
  UNION ALL
  SELECT "groupId", "assignedToUserId", 'MEMBER'::"GroupRole", 1 FROM "Issue" WHERE "assignedToUserId" IS NOT NULL
) m
ORDER BY m."groupId", m."userId", m.rank
ON CONFLICT DO NOTHING;
```

  Chạy `npm run db:deploy && npx prisma generate`, rồi chạy lại `migrate diff` ở trên với `--exit-code` thay cho `--script`. Expected: mã thoát 0, "No difference detected".

- [ ] **Step 4: Bộ test.** Cài `vitest` và `vite` (dev). Cấu hình: môi trường `node`, alias `@` → gốc repo, `fileParallelism: false`, `globalSetup`, `setupFiles`. `resolveTestDatabase(env: Record<string, string | undefined>): string` trong `test/testDatabase.ts` ném lỗi khi thiếu `TEST_DATABASE_URL` hoặc nó trùng `DATABASE_URL`. Cấu hình nạp `.env` và `.env.test.local`, gọi hàm này, rồi đặt `DATABASE_URL` và `DIRECT_URL` của test bằng kết quả. `globalSetup` chạy `prisma migrate deploy` với cùng giá trị. `setup.ts` giả lập `next-auth` với `getServerSession: vi.fn()`.

- [ ] **Step 5: Viết test, chạy và thấy chúng fail.**

```ts
// testDatabase.test.ts
expect(() => resolveTestDatabase({ DATABASE_URL: "a" })).toThrow("TEST_DATABASE_URL");
expect(() => resolveTestDatabase({ DATABASE_URL: "a", TEST_DATABASE_URL: "a" })).toThrow();
expect(resolveTestDatabase({ DATABASE_URL: "a", TEST_DATABASE_URL: "b" })).toBe("b");

// backfill.test.ts — group của ana (cũng là tác giả một issue), issue của ben giao cho cat, xoá hết GroupMember, chạy SQL hai lần
expect(rows).toEqual([ { user: "ana", role: "OWNER" }, { user: "ben", role: "MEMBER" }, { user: "cat", role: "MEMBER" } ]);
```

- [ ] **Step 6:** `scripts/dev-login.mjs <ana|ben|cat>`: dừng nếu host của `DATABASE_URL` không phải `localhost`; tạo ba user `ana|ben|cat@test.dev` nếu chưa có; in giá trị cookie `next-auth.session-token` tạo bằng `encode` của `next-auth/jwt` với `{ sub, name, email }`. Đây là cách xem app với nhiều tài khoản mà không cần Google.
- [ ] **Step 7:** `npm test && npm run typecheck && npm run lint` → tất cả đạt. `npm run db:login ana` → in ra một token.
- [ ] **Step 8:** Commit `feat: add group membership schema and test database`.

---

### Task 4: Phân quyền và cổng truy cập

**Files:** Create `lib/permissions.ts`, `lib/access.ts`, `app/not-found.tsx`. Modify `app/page.tsx`. Test: `test/permissions.test.ts`, `test/access.test.ts`.

**Interfaces:**
- Consumes: các helper test của Task 3.
- Produces:

```ts
// lib/permissions.ts
export type Actor = { userId: string; role: GroupRole };
export type IssueOwnership = { authorId: string; assignedToUserId: string | null };
export function canEditIssue(actor: Actor, issue: IssueOwnership): boolean;
export function canAssignIssue(actor: Actor, issue: IssueOwnership): boolean;
export function canDeleteIssue(actor: Actor, issue: IssueOwnership): boolean;
export function canManageMembers(actor: Actor): boolean;
export function canLeaveGroup(actor: Actor): boolean;

// lib/access.ts
export type CurrentUser = Pick<User, "id" | "name" | "email" | "image">;
export class AccessError extends Error { constructor(readonly status: 400 | 401 | 403 | 404 | 409 | 410 | 429, message: string) }
export function parseId(value: string): number | null;            // chỉ /^\d+$/ và 1..2147483647
export function getCurrentUser(): Promise<CurrentUser | null>;     // session, rồi đọc user trong DB
export function requireUser(): Promise<CurrentUser>;               // 401
export function requireMembership(groupId: string | number): Promise<{ user: CurrentUser; group: Group; actor: Actor }>;   // 401, 404
export function requireIssue(issueId: string | number): Promise<{ user: CurrentUser; group: Group; issue: Issue; actor: Actor }>; // 401, 404
export function apiRoute<C>(handler: (req: NextRequest, ctx: C) => Promise<Response>): (req: NextRequest, ctx: C) => Promise<Response>;
export function guardPage<T>(access: Promise<T>): Promise<T>;      // 401 → redirect("/"); 403, 404 → notFound(); lỗi khác → ném tiếp
```

`apiRoute` đổi `AccessError` thành status của nó, `ZodError` thành 400 với câu lỗi đầu tiên, `SyntaxError` từ `req.json()` thành 400 `"Invalid JSON"`. Lỗi khác: `console.error` và 500 `"Something went wrong"`.

- [ ] **Step 1: Viết test, chạy và thấy chúng fail.**

```ts
// permissions.test.ts — bảng [vai trò, quan hệ, edit, assign, delete]
it.each([
  ["OWNER",  "none",     true,  true,  true],
  ["MEMBER", "author",   true,  true,  true],
  ["MEMBER", "assignee", true,  false, false],
  ["MEMBER", "none",     false, false, false],
])
// canManageMembers: OWNER true, MEMBER false. canLeaveGroup: OWNER false, MEMBER true.

// access.test.ts
expect(["12", "0", "-1", "12abc", "1.5", "", "99999999999"].map(parseId)).toEqual([12, null, null, null, null, null, null]);
// getCurrentUser: session có id không tồn tại trong DB → null
// requireMembership và requireIssue: chưa đăng nhập → 401; người ngoài → 404; id không tồn tại → 404; "12abc" → 404; thành viên → actor đúng vai trò
// apiRoute: rawBody "{oops" với handler gọi req.json() → 400 { error: "Invalid JSON" }; lỗi thường → 500 { error: "Something went wrong" }
```

- [ ] **Step 2:** Viết `lib/permissions.ts` và `lib/access.ts`. `getCurrentUser` bọc bằng `cache` của React để một request chỉ đọc một lần. `requireIssue` không phân biệt "không tồn tại" và "người ngoài": cùng 404 `"Not found"`.
- [ ] **Step 3:** `app/page.tsx` dùng `getCurrentUser()` thay cho `getServerSession`, nên cookie cũ không gây vòng lặp. `app/not-found.tsx`: tiêu đề "Page not found", câu "This page doesn't exist, or you don't have access to it.", link "Back to your groups" → `/dashboard/groups`.
- [ ] **Step 4:** `npm test && npm run typecheck && npm run lint` → tất cả đạt. Commit `feat: add permission rules and access layer`.

---

### Task 5: API group và thành viên

**Files:** Modify `app/api/groups/route.ts`, `app/validationSchema.ts`, `app/dashboard/_components/GroupDialog.tsx`, `app/dashboard/_components/GroupList.tsx`. Create `app/api/groups/[groupId]/members/route.ts`, `app/api/groups/[groupId]/members/[userId]/route.ts`, `lib/groups.ts`, `app/helper/apiErrorMessage.ts`. Test: `test/groups.test.ts`, `test/members.test.ts`.

**Interfaces:**
- Consumes: `apiRoute`, `requireUser`, `requireMembership`, `canManageMembers`, `canLeaveGroup`, các helper test.
- Produces:

```ts
// lib/groups.ts
export type MemberDto = { id: string; name: string | null; image: string | null; email: string | null; role: GroupRole };
export function listMyGroups(userId: string): Promise<Group[]>;           // theo tên
export function listMembers(groupId: number): Promise<MemberDto[]>;       // chủ trước, rồi theo tên
export function removeMember(groupId: number, userId: string): Promise<void>; // transaction: bỏ giao issue trong group, xoá GroupMember
// app/helper/apiErrorMessage.ts
export function apiErrorMessage(error: unknown): string;                  // response.data.error, hoặc "Something went wrong"
```

- `GET /api/groups` → `{ groups }`. `POST` → 201 `{ group }`. `GET members` → `{ members }`. `DELETE member` → 200 `{}`.

- [ ] **Step 1: Viết test, thấy chúng fail.**

```ts
// groups
// POST { groupName: "Mobile", color: "#112233" } → 201, và ana có GroupMember OWNER
// ana tạo lại "Mobile" → 400 "You already have a group with this name"; ben tạo "Mobile" → 201
// groupName "   " → 400; color "red;}" → 400
// GET: ben chỉ thấy group mà ben là thành viên
// members
// GET: thành viên 200 và đúng 5 trường của MemberDto; người ngoài 404
// chủ xoá ben → 200; issue giao cho ben trong group này thành null; issue ở group khác vẫn giao cho ben; issue ben tạo vẫn còn
// ben tự rời → 200; ben xoá cat → 403; chủ tự rời → 403; xoá người không phải thành viên → 404; người ngoài → 404
```

- [ ] **Step 2:** Đổi `createGroupSchema`: `groupName` có `.trim().min(1, "Group name is required").max(255)`, `color` khớp `/^#[0-9a-fA-F]{6}$/`, tuỳ chọn.
- [ ] **Step 3:** Viết `lib/groups.ts` và ba route. Tạo group kèm `members: { create: { userId, role: "OWNER" } }` trong một lệnh. Đổi lỗi Prisma `P2002` thành 400. Bỏ `revalidatePath` và `console.log`; `GroupDialog` đã gọi `router.refresh()`.
- [ ] **Step 4:** `GroupList` dùng `guardPage(requireUser())` và `listMyGroups`. `GroupDialog`: lỗi lấy từ `apiErrorMessage`, xoá lỗi cũ khi mở lại, placeholder "Enter your full name" → "Group name".
- [ ] **Step 5:** `npm test && npm run typecheck && npm run lint` → đạt. Commit `feat: add group members API`.

---

### Task 6: API issue và thông báo

**Files:** Modify `app/api/issue/route.ts`, `app/api/issue/[id]/route.ts`, `app/api/noti/[id]/route.ts`, `app/validationSchema.ts`, `app/NavBar.tsx`, `app/issues/_components/IssueForm.tsx`, `app/issues/[id]/AssignSelect.tsx`, `app/layout.tsx`. Create `app/api/noti/route.ts`. Test: `test/issues.test.ts`, `test/noti.test.ts`.

**Interfaces:**
- Consumes: Task 3 và 4.
- Produces:

```ts
// app/validationSchema.ts
createIssueSchema   // { title, description, priority, groupId: số nguyên dương }
updateIssueSchema   // { title, description, status, priority } — dùng cho form
patchIssueSchema    // updateIssueSchema.partial() + assignedToUserId?: string | null  (thay patchCreateIssueSchema)
```

- `POST /api/issue` → 201 `{ issue }`. `PATCH` → `{ issue }`. `DELETE` → `{}`. `GET /api/noti` → mảng tối đa 10 thông báo. `PATCH /api/noti/[id]` (không body) → `{}`.

- [ ] **Step 1: Viết test, thấy chúng fail.**

```ts
// POST: thành viên → 201, tác giả là người đăng nhập, có một IssueNoti CREATE; người ngoài → 404, không có issue mới
// POST: title "  " → 400; description "  " → 400; priority "URGENT" → 400
// PATCH { status: "CLOSED" }: người được giao → 200; thành viên khác → 403; người ngoài → 404
// PATCH { status: "DONE" } → 400 (hiện nay API không kiểm tra trường này)
// PATCH { assignedToUserId }: tác giả giao cho thành viên → 200; giao cho người ngoài → 400 "Assignee must be a group member"
// PATCH { assignedToUserId: null }: người được giao (không phải tác giả) → 403
// PATCH { title: "x", assignedToUserId: ben.id } bởi người được giao → 403, và title không đổi
// DELETE issue đã có thông báo: tác giả → 200 và thông báo cũng mất; người được giao → 403; người ngoài → 404
// GET /api/noti: chỉ có thông báo của group mình; receiver là người khác thì không thấy
// PATCH /api/noti/[id]: thành viên → 200, markAsRead true; người ngoài → 404; chưa đăng nhập → 401
```

- [ ] **Step 2:** Đổi schema. `title` và `description` dùng `.trim().min(1)`, giữ câu lỗi hiện có. Mô tả tối đa 65535 ở cả hai schema.
- [ ] **Step 3:** Viết lại các route với `apiRoute`. `POST` tạo issue và thông báo trong một transaction. `PATCH` kiểm tra mọi quyền cần có trước khi ghi: có trường nội dung → `canEditIssue`; có `assignedToUserId` → `canAssignIssue`. Bỏ `POST` và `GET` trong `noti/[id]`.
- [ ] **Step 4:** Nối lại giao diện để app vẫn chạy: `NavBar` gọi `/api/noti` và `PATCH` không body; `IssueForm` gửi `groupId: Number(group)`. Đưa `<Toaster>` ra khỏi `NotificationBox` lên `NavBar`, và bỏ `id` chung trong `toastOptions`: hiện nay toast mất khi API thông báo lỗi, và các toast ghi đè nhau.
- [ ] **Step 5: Tạm tắt realtime.** Bỏ hai lệnh `emit` (`new-issue`, `assign-to-user`), và bỏ `SocketProvider` khỏi `app/layout.tsx`. Giữ file `app/_socket/SocketProvider.tsx` và `app/helper/socket.ts` cho phần 2, có một dòng chú thích lý do. Client không kết nối nữa, nên nó cũng không nhận thông báo giả từ server.
- [ ] **Step 6:** `npm test && npm run typecheck && npm run lint` → đạt. Commit `fix: enforce group permissions on issue and notification APIs`.

---

### Task 7: Lời mời

**Files:** Create `lib/invitations.ts`, `lib/invitationEmail.tsx`, `app/api/groups/[groupId]/invitations/route.ts`, `app/api/invitations/[id]/route.ts`, `app/api/invitations/[id]/accept/route.ts`, `app/api/invitations/[id]/decline/route.ts`. Modify `lib/mail.ts`, `app/_components/EmailTemplate.tsx`, `app/validationSchema.ts`, `app/NavBar.tsx`. Delete `app/_components/InvitedDialog.tsx`, `app/actions/inviteMember.ts`, `app/hooks/useDebounce.ts`. Test: `test/invitationRules.test.ts`, `test/invitations.test.ts`.

**Interfaces:**
- Consumes: Task 3 và 4, `listMembers`.
- Produces:

```ts
// lib/invitations.ts
export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const RESEND_COOLDOWN_MS = 60 * 1000;
export const MAX_PENDING_INVITES = 20;
export type InvitationView = "SIGNED_OUT" | "WRONG_ACCOUNT" | "PENDING" | "ACCEPTED" | "UNAVAILABLE";
export type PendingInviteDto = { id: string; email: string; expiresAt: Date; expired: boolean; url: string };
export function normalizeEmail(email: string): string;   // trim, chữ thường
export function maskEmail(email: string): string;
export function inviteUrl(id: string): string;           // `${NEXT_PUBLIC_URL}/invite/${id}`
export function getInvitationView(o: { invitation: Pick<Invitation, "status" | "expiresAt" | "email">; userEmail: string | null; isMember: boolean; now: Date }): InvitationView;
export function listPendingInvitations(groupId: number): Promise<PendingInviteDto[]>; // cả lời mời hết hạn, mới nhất trước
// lib/invitationEmail.tsx
export function sendInvitationEmail(o: { to: string; groupName: string; inviterName: string; url: string }): Promise<void>; // ném lỗi khi gửi hỏng
```

`userEmail: null` nghĩa là chưa đăng nhập. Thứ tự xét của `getInvitationView`: `DECLINED`, `CANCELED`, hoặc `PENDING` với `expiresAt <= now` → `UNAVAILABLE`; chưa đăng nhập → `SIGNED_OUT`; khác email → `WRONG_ACCOUNT`; `ACCEPTED` → `ACCEPTED` nếu còn là thành viên, nếu không → `UNAVAILABLE`; còn lại → `PENDING`.

- [ ] **Step 1: Test quy tắc thuần, thấy chúng fail.**

```ts
expect(normalizeEmail("  Hoa@Gmail.COM ")).toBe("hoa@gmail.com");
expect(maskEmail("nhan@gmail.com")).toBe("n***@gmail.com");
expect(maskEmail("a@b.co")).toBe("a***@b.co");
// getInvitationView: mỗi nhánh ở trên một ca, và thêm:
//   userEmail "HOA@gmail.com" với lời mời "hoa@gmail.com" → "PENDING"
//   expiresAt bằng đúng now → "UNAVAILABLE"
//   đã hết hạn và chưa đăng nhập → "UNAVAILABLE"
```

- [ ] **Step 2: Test API, thấy chúng fail.** Giả lập `@/lib/invitationEmail`.

```ts
// mời " Hoa@Test.dev " → 201 { invitation, url, emailSent: true }; email lưu là "hoa@test.dev"; hạn = lúc gửi + 7 ngày
// sendInvitationEmail ném lỗi → 201, emailSent: false, lời mời vẫn PENDING
// thành viên thường mời → 403; người ngoài → 404; "abc" → 400
// mời người đã là thành viên (khác hoa thường) → 409 "This person is already a member"
// mời lại trong 60 giây → 429, kể cả khi lời mời vừa bị huỷ; sau 60 giây → 201, cùng id, hạn mới, PENDING
// đã có 20 lời mời còn hạn → 409; lời mời hết hạn không tính vào 20; gửi lại một trong 20 vẫn được
// GET: chủ → danh sách; thành viên → 403
// huỷ: chủ → 200, CANCELED; thành viên → 403; người ngoài → 404; lời mời không còn PENDING → 409
// accept: đúng email → 200 { groupId }, là MEMBER; sai email → 403; hết hạn → 410; bị huỷ → 410; id lạ → 404
// accept hai lần liên tiếp, và hai request cùng lúc bằng Promise.all → đều 200, chỉ một GroupMember
// ben accept, chủ xoá ben, ben accept lại link cũ → 410, ben vẫn không phải thành viên; chủ mời lại → accept được
// decline: 200, DECLINED; decline lần nữa → 410; sai email → 403
```

- [ ] **Step 3:** Viết `lib/invitations.ts`.
- [ ] **Step 4:** `sendMail` trong `lib/mail.ts`: bỏ `verify` và mọi `try/catch`, để lỗi đi ra ngoài. `EmailTemplate` nhận `{ groupName, inviterName, url }`. Tiêu đề email: `{inviterName} invited you to {groupName} on Issue Tracker`. Thân: `{inviterName} invited you to join {groupName}`, nút "View invitation", và link dạng chữ. Nếu người mời không có tên, dùng email của họ. Xoá ba file trong danh sách Delete và bỏ `InvitedDialog` khỏi `NavBar`; trang Members ở Task 10 thay thế nó.
- [ ] **Step 5:** Viết bốn route. `accept` chạy trong một transaction:

```ts
const claimed = await tx.invitation.updateMany({
  where: { id, status: "PENDING", expiresAt: { gt: now } },
  data: { status: "ACCEPTED", respondedAt: now },
});
if (claimed.count === 1) await tx.groupMember.upsert({ /* tạo MEMBER, update rỗng */ });
else /* đọc lại: ACCEPTED và còn là thành viên → thành công; nếu không → 410 "This invite is no longer available" */
```

  Gửi email sau khi đã ghi lời mời, bên ngoài transaction. Khi gửi hỏng: `console.error` và `emailSent: false`.
- [ ] **Step 6:** `npm test && npm run typecheck && npm run lint` → đạt. Commit `feat: add group invitations API`.

---

### Task 8: Trang issue của group

**Files:**
- Create: `lib/issueQuery.ts`, `app/dashboard/groups/[groupId]/layout.tsx`, `app/dashboard/groups/[groupId]/_components/GroupTabs.tsx`, `app/dashboard/groups/[groupId]/issues/{page,loading}.tsx`, `app/dashboard/groups/[groupId]/issues/new/page.tsx`
- Move: `app/issues/list/{IssueActions,IssueStatusFilter,IssueTable}.tsx` → `app/dashboard/groups/[groupId]/issues/_components/`; `app/dashboard/groups/{page,loading}.tsx` → `app/dashboard/groups/(overview)/`
- Modify: `app/_components/Pagination.tsx`, `app/issues/_components/IssueForm.tsx`, `app/dashboard/_components/GroupList.tsx`, `app/dashboard/_components/SideBar.tsx`, `app/issues/edit/[id]/page.tsx`
- Delete: `app/issues/list/`, `app/issues/new/`, `app/dashboard/groups/[id]/`
- Test: `test/issueQuery.test.ts`

Nhóm `(overview)` giữ skeleton của danh sách group khỏi hiện ra ở các trang con. Nó cũng cho phép layout trả đúng status 404.

**Interfaces:**
- Consumes: `guardPage`, `requireMembership`.
- Produces:

```ts
// lib/issueQuery.ts
export const PAGE_SIZE = 10;
export type SortField = "title" | "priority" | "status" | "createdAt";
export type IssueListQuery = { status?: Status; orderBy: SortField; dir: "asc" | "desc"; page: number };
export function parseIssueQuery(raw: Record<string, string | string[] | undefined>): IssueListQuery;
export function issueQueryString(query: IssueListQuery, change: Partial<IssueListQuery>): string; // "" hoặc "?..."; bỏ các giá trị mặc định
export function clampPage(page: number, itemCount: number): number;                               // tối thiểu 1
// IssueForm
type IssueFormProps = { groupId: number; issue?: Issue };
```

- [ ] **Step 1: Viết test, thấy chúng fail.**

```ts
const defaults = { status: undefined, orderBy: "createdAt", dir: "desc", page: 1 };
expect(parseIssueQuery({})).toEqual(defaults);
expect(parseIssueQuery({ status: "DONE", orderBy: "password", dir: "up", page: "-1" })).toEqual(defaults);
expect(parseIssueQuery({ status: ["OPEN", "CLOSED"], page: "2abc" })).toEqual(defaults);
expect(parseIssueQuery({ status: "OPEN", orderBy: "title", dir: "asc", page: "3" })).toEqual({ status: "OPEN", orderBy: "title", dir: "asc", page: 3 });
expect(issueQueryString({ status: "OPEN", orderBy: "title", dir: "asc", page: 3 }, { status: "CLOSED", page: 1 })).toBe("?status=CLOSED&orderBy=title&dir=asc");
expect(issueQueryString({ ...defaults, status: "OPEN" }, { status: undefined })).toBe("");
expect([clampPage(5, 11), clampPage(2, 10), clampPage(1, 0)]).toEqual([2, 1, 1]);
```

- [ ] **Step 2:** Viết `lib/issueQuery.ts`. Chạy `npm test` → đạt.
- [ ] **Step 3: Layout group.** `guardPage(requireMembership(groupId))`, tên group, ô màu nhỏ của group, nút "New issue", và `GroupTabs` (Radix `TabNav`): "Issues", "Members". Tab đang chọn theo `usePathname`. Mỗi page bên trong vẫn tự gọi `requireMembership`, vì layout không bảo vệ page.
- [ ] **Step 4: Trang danh sách.** Đếm trước, rồi `clampPage`, rồi `findMany` với `orderBy: [{ [orderBy]: dir }, { id: "desc" }]`. `IssueTable`, `Pagination` và `IssueStatusFilter` nhận `query: IssueListQuery` qua props và tạo link bằng `issueQueryString`. Bộ lọc hiện giá trị đang có trên URL và về trang 1 khi đổi. Tiêu đề issue link tới `/issues/{id}`. Nút phân trang có `aria-label`. Trống không lọc: "No issues yet" và "Create the first issue". Trống do lọc: "No issues match this filter" và "Clear filter".
- [ ] **Step 5: Tạo issue.** Trang `new` gọi `requireMembership` rồi hiện `IssueFormLoader groupId`. `IssueForm` bỏ `useSearchParams`, `usePathname` và prop `assignee`. Tạo xong: toast "Issue created", về `/dashboard/groups/{groupId}/issues` và `router.refresh()`. Sửa xong: toast "Issue updated", về `/issues/{id}`. Trang sửa hiện có truyền `groupId={issue.groupId}`. Lỗi: hiện `apiErrorMessage`. Ô tiêu đề và mô tả có nhãn thấy được. Ô "Priority" chỉ khoá khi issue đang `CLOSED`.
- [ ] **Step 6:** `GroupList` link tới `/dashboard/groups/{id}/issues`. Link "Group" ở `SideBar` → `/dashboard/groups`. Xoá các thư mục trong danh sách Delete.
- [ ] **Step 7:** `npm test && npm run typecheck && npm run lint && npm run build` → đạt. `grep -rn "issues/list\|issues/new?\|?group=" app` → chỉ còn trong `IssueSumary.tsx` (chưa dùng, thuộc phần 3).
- [ ] **Step 8: Xem trong trình duyệt** với cookie từ `npm run db:login ana`: tạo group, tạo 11 issue, lọc, sắp xếp, sang trang 2. Mở `/dashboard/groups/999/issues` → trang 404.
- [ ] **Step 9:** Commit `feat: move issue list under group routes`.

---

### Task 9: Chi tiết, sửa, giao và xoá issue

**Files:** Modify `app/issues/[id]/{page,IssueDetails,AssignSelect,EditIssueButton,DeleteIssueButton}.tsx`, `app/issues/_components/IssueForm.tsx`. Move `app/issues/edit/[id]/{page,loading}.tsx` → `app/issues/[id]/edit/`. Create `app/_components/ConfirmDialog.tsx`. Delete `app/api/users/route.ts`, `app/issues/edit/`.

**Interfaces:**
- Consumes: `requireIssue`, `guardPage`, `canEditIssue`, `canAssignIssue`, `canDeleteIssue`, `GET /api/groups/[groupId]/members`, `apiErrorMessage`.
- Produces:

```tsx
// ConfirmDialog — onConfirm ném lỗi thì hộp vẫn mở, hiện apiErrorMessage; nút bị khoá khi đang chạy
type ConfirmDialogProps = { trigger: React.ReactNode; title: string; description: string; confirmLabel: string; onConfirm: () => Promise<void> };
// AssignSelect
type AssignSelectProps = { issueId: number; groupId: number; assignedToUserId: string | null; disabled: boolean };
```

- [ ] **Step 1:** Viết `ConfirmDialog` trên Radix `AlertDialog`.
- [ ] **Step 2: Trang chi tiết.** Lấy issue qua `guardPage(requireIssue(id))`. `generateMetadata` cũng đi qua `requireIssue`; khi bị từ chối, tiêu đề là "Page not found", để tiêu đề issue không lộ ra. Thêm link về danh sách của group và huy hiệu ưu tiên. Nút sửa chỉ hiện khi `canEditIssue`, nút xoá khi `canDeleteIssue`. `AssignSelect` luôn hiện, và khoá khi không có `canAssignIssue`.
- [ ] **Step 3: `AssignSelect`.** Đọc `/api/groups/{groupId}/members`, `queryKey: ["members", groupId]`. Giá trị trong ô chỉ đổi sau khi API thành công; nếu lỗi, ô giữ người cũ và toast lỗi. Nhãn: "Assignee". Lỗi khi tải danh sách: hiện "Couldn't load members", không ẩn cả ô.
- [ ] **Step 4: Sửa và xoá.** Trang `/issues/[id]/edit`: không có `canEditIssue` → `notFound()`. Sửa xong về `/issues/{id}`. `EditIssueButton` là một link có kiểu nút (`Button asChild`). Xoá qua `ConfirmDialog`, xong về `/dashboard/groups/{groupId}/issues`.
- [ ] **Step 5:** Xoá `/api/users`. `grep -rn "api/users\|issues/edit" app` → không có kết quả.
- [ ] **Step 6:** `npm test && npm run typecheck && npm run lint && npm run build` → đạt.
- [ ] **Step 7: Xem trong trình duyệt.** Thêm ben vào group bằng SQL trên database dev. Ana tạo issue, giao cho ben, sửa, đóng, xoá. Ben mở issue của ana không giao cho mình: không có nút sửa và xoá, `/issues/{id}/edit` là trang 404. Cat mở `/issues/{id}`: trang 404. Trang này có `loading.tsx`, nên status HTTP có thể là 200 dù giao diện là 404; điều đó chấp nhận được.
- [ ] **Step 8:** Commit `feat: apply permissions to issue pages`.

---

### Task 10: Trang thành viên

**Files:** Create `app/dashboard/groups/[groupId]/members/{page,loading}.tsx` và `_components/{MemberList,InviteForm,PendingInvites,LeaveGroupButton}.tsx` cùng thư mục.

**Interfaces:** Consumes `requireMembership`, `canManageMembers`, `canLeaveGroup`, `listMembers`, `listPendingInvitations`, các API của Task 5 và 7, `ConfirmDialog`, `apiErrorMessage`.

- [ ] **Step 1:** Trang đọc dữ liệu ở server theo bản phác trong mục 10 của spec. Phần mời và lời mời đang chờ chỉ hiện, và chỉ được đọc từ database, khi `canManageMembers`.
- [ ] **Step 2: `MemberList`.** Ảnh, tên (hoặc email nếu không có tên), email, vai trò. Nút "Remove" cho từng thành viên thường, chỉ chủ thấy. Hộp xác nhận nói rõ: "Issues assigned to {name} in this group will become unassigned."
- [ ] **Step 3: `InviteForm`.** Ô email có nhãn. Thành công: toast "Invite sent to {email}", xoá ô. `emailSent: false`: khung cảnh báo "The invite was created, but the email could not be sent. Share this link instead." kèm link và nút "Copy link". Lỗi 400, 409, 429: hiện câu lỗi ngay dưới ô.
- [ ] **Step 4: `PendingInvites`.** "Expires in {n} days" (`formatDistanceToNowStrict` của date-fns) hoặc "Expired". Ba nút: "Copy link", "Resend", "Cancel". Mỗi nút có `aria-label` kèm email. "Resend" gọi lại API mời với cùng email. Lời mời hết hạn không có "Copy link".
- [ ] **Step 5: `LeaveGroupButton`.** Chỉ hiện khi `canLeaveGroup`. Xác nhận, gọi `DELETE` với id của mình, về `/dashboard/groups`.
- [ ] **Step 6:** `npm run typecheck && npm run lint && npm run build` → đạt. Trong trình duyệt: ana mời một email, sao chép link, gửi lại ngay (thấy lỗi chờ), huỷ. Ben chỉ thấy danh sách và "Leave group". Thử toàn bộ bằng bàn phím, và ở chiều rộng 375px: không cuộn ngang.
- [ ] **Step 7:** Commit `feat: add group members page`.

---

### Task 11: Trang lời mời

**Files:** Create `app/invite/[id]/page.tsx`, `app/invite/[id]/InviteActions.tsx`.

**Interfaces:** Consumes `getCurrentUser`, `getInvitationView`, `maskEmail`, API `accept` và `decline`.

- [ ] **Step 1:** Trang đọc lời mời, group và người mời. Không có → `notFound()`. Tính `isMember` từ database, rồi hiện theo `getInvitationView`:

| View | Tiêu đề và nội dung | Nút |
|---|---|---|
| `SIGNED_OUT` | "Join {group}" / "{inviter} invited you to this group on Issue Tracker." | "Sign in with Google" |
| `WRONG_ACCOUNT` | "This invite is for another account" / "It was sent to {email đã che}. You are signed in as {email của tôi}." | "Switch account" |
| `PENDING` | như `SIGNED_OUT` | "Accept", "Decline" |
| `ACCEPTED` | "You're already in {group}" | "Open group" |
| `UNAVAILABLE` | "This invite is no longer available" / "Ask the group owner for a new one." | "Go to your groups" |

- [ ] **Step 2: `InviteActions`.** Cả "Sign in" và "Switch account" gọi `signIn("google", { callbackUrl: "/invite/{id}" }, { prompt: "select_account" })`. Accept xong: `/dashboard/groups/{groupId}/issues`. Decline xong: `/dashboard/groups`, toast "Invite declined". Lỗi 410: `router.refresh()` để trang hiện trạng thái mới.
- [ ] **Step 3:** `npm run typecheck && npm run lint && npm run build` → đạt. Trong trình duyệt, ana mời `cat@test.dev`, rồi mở link khi: chưa đăng nhập, là ben, là cat. Cat chấp nhận và vào thẳng danh sách issue. Mở lại link: "You're already in". Ana xoá cat, cat mở lại link: "no longer available".
- [ ] **Step 4:** Commit `feat: add invitation page`.

---

### Task 12: Kiểm tra cuối và hướng dẫn phát hành

**Files:** Create `docs/releasing-foundation.md`. Modify `README.md` (phần cài đặt: `.env.example`, `db:up`, `db:deploy`, `dev`, `test`).

- [ ] **Step 1:** Từ database trống (`docker compose down -v`), làm theo README tới khi app chạy. Việc này xoá database dev trên máy, không phải Neon.
- [ ] **Step 2:** Chạy `npm test && npm run typecheck && npm run lint && npm run build`. Chạy `git ls-files .env` → trống. Chạy `grep -rn "console.log" app lib` → chỉ còn trong file socket của phần 2, hoặc không có.
- [ ] **Step 3:** Đi trọn luồng với ana, ben, cat trong trình duyệt: tạo group, mời, chấp nhận, tạo issue, giao, sửa, đóng, xoá. Cat là người ngoài: gọi từng API của group và issue, tất cả trả 404.
- [ ] **Step 4:** Viết `docs/releasing-foundation.md`, dành cho chủ dự án, theo thứ tự:
  1. Đổi 4 secret trong mục 4 của spec. Kiểm tra Vercel có đủ biến trong `.env.example`. `NEXTAUTH_URL` và `NEXT_PUBLIC_URL` ở Vercel phải là địa chỉ production, vì link mời dùng nó. Google Console phải có đúng redirect URI.
  2. Sao lưu `.env`, và tạo một Neon branch làm bản sao lưu database.
  3. Trên bản sao đó, chạy `prisma migrate status`. Chạy câu lệnh tìm tên group trùng: `SELECT "creatorId", "name", count(*) FROM "Group" GROUP BY 1, 2 HAVING count(*) > 1;`. Nếu có trùng, đổi tên trước.
  4. Chạy `prisma migrate deploy` trên bản sao, và mở app với nó. Nếu đạt, chạy trên production.
  5. Merge `feat/foundation` vào `main`.
  6. Kiểm tra bằng hai tài khoản Google thật, gồm một email mời thật.
- [ ] **Step 5:** Commit `docs: add setup and release guide`. Dừng ở đây. Chủ dự án quyết định việc phát hành.
