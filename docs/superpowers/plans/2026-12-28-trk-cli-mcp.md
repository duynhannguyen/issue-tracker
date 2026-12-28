# `trk` CLI and MCP Server Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a person or an AI agent do daily issue work from a terminal, with one Windows binary that is both a CLI and an MCP server, authenticated by revocable personal access tokens.

**Architecture:** `apiRoute` gains a per-handler opt-in for tokens. A token request runs inside an `AsyncLocalStorage`, so `getCurrentUser` and every existing membership check work unchanged. In `cli/`, one `core.Service` holds the use cases; the cobra commands and the MCP tools are two thin layers over it.

**Tech Stack:** Next.js 16, Prisma 5, Zod 3, Radix Themes, Vitest 5, Playwright; Go 1.26+ with `github.com/spf13/cobra` v1.10.2, `github.com/modelcontextprotocol/go-sdk` v1.9.1, `golang.org/x/term` v0.49.0.

**Spec:** [2026-12-28-trk-cli-mcp-design.md](../specs/2026-12-28-trk-cli-mcp-design.md)

## Global Constraints

- Work on branch `feat/trk-cli`. Do not push, tag, release or open a pull request.
- **Never run a migration or a script against `.env` (production Neon).** Prisma CLI reads `.env` by itself, so every Prisma command that opens a database must name the local one, as written in this plan.
- `lib/permissions.ts` stays pure, `lib/access.ts` stays the only access gate, limits live in `lib/*Constants.ts`. Files the browser imports take only types from Prisma.
- A raw token is never stored in the database, logged, put in a command-line argument, or sent over plain HTTP to a host that is not `localhost` / `127.0.0.1`.
- No business rules in Go: the server validates and decides. Go only maps names to ids and formats.
- No rate limiting, delete, bulk, attachment, reaction or group/label/member management in `trk`.
- UI follows `test/darkMode.test.ts`: no `bg-white`, `bg-black`, `text-black`; every `border`/`divide` class has a Radix color token.
- Commit messages: lowercase conventional prefix (`feat:`, `test:`, `ci:`, `docs:`), ending with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Environment (checked on 2026-12-28)

Docker runs. The database container `issue-tracker-db-1` was stopped; it is now up on `127.0.0.1:5433` with both `issue_tracker` and `issue_tracker_test`. Go 1.27.0, Node 22, `pwsh` 7 and Windows PowerShell 5.1 are installed, and Playwright's Chromium is present. Baseline: 443 unit tests and 13 E2E tests pass. Run from `D:\issue-tracker`, in Git Bash:

```bash
npm run db:up                       # if 5433 is closed; nothing to download
npx vitest run test/NAME.test.ts    # one file
npm test                            # all, about 40 s; empties issue_tracker_test
npm run typecheck && npm run lint
# next build reads .env, so name the test database for it:
DB=postgresql://postgres:postgres@127.0.0.1:5433/issue_tracker_test
DATABASE_URL=$DB DIRECT_URL=$DB npm run e2e
go -C cli vet ./... && go -C cli test ./...
```

Vitest and Playwright share one database: never run them at the same time. `Realtime publish failed … ECONNREFUSED` in the E2E log is normal: no socket server runs.

## Review Focus

1. **Text that Windows PowerShell writes** (`>` makes UTF-16 with a BOM; a file can start with a UTF-8 BOM): `--body-file`, `--body -` and a piped token must arrive intact, Vietnamese letters included, and undecodable bytes must be an error, not `U+FFFD`. [Task 7]
2. **Upgrading while an MCP client runs `trk.exe`:** Windows locks the file, but re-running `install.ps1` must still upgrade it. [Task 9]
3. **A write whose answer is lost** (timeout, a 502 HTML page): the message must say the change may have been saved, so nobody blindly creates it twice. [Task 5]
4. **A typo in a label or assignee on create:** it must fail before the `POST`, so no half-made issue appears. [Task 6]
5. **Issue text with terminal escape codes**, written by another group member: human output must not pass them to the terminal. [Task 7]

## Decisions made here

- **Opt-in** is a second argument: `apiRoute(handler, { allowToken: true })`.
- `GET /api/issue` also refuses unknown and repeated parameters, a label of another group, and an assignee who is not a member (`400`): each would otherwise give a list the caller did not ask for. List rows leave out `description` (up to 64 KB each).
- The page is linked from the account menu in the navigation bar, not from the top links, which signed-out visitors also see.
- `trk mcp` starts without a token and reads the config on each call. The client then shows "not signed in" instead of a dead server, and `trk login` works without a restart.
- `trk` follows no redirects at all. The API never sends one, and this covers "not to another host".
- `create` and `edit` print what the server answered to the write, without reading the issue again.
- The saved default group belongs to the saved URL, like the token, and is ignored when `TRK_URL` differs.
- The CLI's CI job runs on Windows, the only platform we ship, so that it can also test `install.ps1`.

## File Structure

| File | Action | Responsibility |
|---|---|---|
| `prisma/schema.prisma`, `prisma/migrations/20261228120000_api_tokens/migration.sql` | Modify / Create | `ApiToken` |
| `lib/apiTokensConstants.ts` | Create | Browser-safe limits and `ApiTokenDto` |
| `lib/apiTokens.ts` | Create | Generate, hash, authenticate and list tokens. Must not import `lib/access.ts` (cycle) |
| `lib/access.ts` | Modify | Opt-in, token context |
| `app/api/me/route.ts` | Create | Who am I |
| `lib/issueApiConstants.ts`, `lib/issueRead.ts` | Create | API page limits; issue DTOs and queries |
| `app/api/issue/route.ts`, `app/api/issue/[id]/route.ts` | Modify | New `GET`; opt-in |
| `app/api/tokens/route.ts`, `app/api/tokens/[id]/route.ts` | Create | Manage tokens (session only) |
| `app/settings/tokens/page.tsx`, `_components/TokenForm.tsx`, `_components/TokenList.tsx` | Create | Token page |
| `app/NavBar.tsx`, `proxy.ts`, `app/validationSchema.ts`, `test/helpers.ts`, `playwright.config.ts` | Modify | Link, matcher, schemas, test support |
| `cli/main.go` | Create | Wires the real environment |
| `cli/internal/config/` | Create | File, environment, URL rules |
| `cli/internal/api/` | Create | HTTP client and types |
| `cli/internal/core/` | Create | Names to ids, use cases |
| `cli/internal/cmd/` | Create | Cobra commands, text input, output, exit codes |
| `cli/internal/mcpserver/` | Create | MCP tools |
| `cli/internal/fakeapi/` | Create | Fake server shared by Go tests |
| `.github/workflows/ci.yml`, `.github/workflows/release-cli.yml` | Modify / Create | Test, release |
| `public/install.ps1`, `cli/installer_windows_test.go` | Create | Installer and its test |
| `README.md`, `docs/releasing-trk.md`, `.gitignore` | Modify / Create | Docs; ignore `/cli/*.exe`, `/cli/dist/` |

---

### Task 1: Token model and opt-in authentication

**Files:**
- Create: `lib/apiTokensConstants.ts`, `lib/apiTokens.ts`, `app/api/me/route.ts`, `prisma/migrations/20261228120000_api_tokens/migration.sql`
- Modify: `prisma/schema.prisma`, `lib/access.ts`, `test/helpers.ts`, and the opted-in handlers listed in Step 5
- Test: `test/apiTokenAuth.test.ts`, `test/apiTokenRoutes.test.ts`

**Interfaces — Produces:**
```ts
// lib/apiTokensConstants.ts
TOKEN_PREFIX = "trk_"; TOKEN_PREVIEW_LENGTH = 8; MAX_TOKEN_NAME_LENGTH = 50; MAX_ACTIVE_TOKENS = 10;
TOKEN_LIFETIMES_DAYS = [30, 90, 365] as const; DEFAULT_TOKEN_LIFETIME_DAYS = 90; LAST_USED_INTERVAL_MS = 60_000;
type TokenState = "active" | "expired" | "revoked";
type ApiTokenDto = { id: string; name: string; preview: string; createdAt: string; expiresAt: string; lastUsedAt: string | null; state: TokenState };
// lib/apiTokens.ts
generateToken(): string                       // "trk_" + randomBytes(32) as base64url
hashToken(raw: string): string                // SHA-256 hex
authenticateApiToken(raw: string, now?: Date): Promise<TokenAuth | null>
type TokenAuth = { user: CurrentUser; expiresAt: Date }   // import CurrentUser as a type only
// lib/access.ts
apiRoute<C>(handler, options?: { allowToken?: boolean })
getTokenAuth(): TokenAuth | null              // null for a session request
// test/helpers.ts
createToken(user: User, overrides?: { expiresAt?: Date; revokedAt?: Date }): Promise<string>  // returns the raw token
call(handler, { ..., headers?: Record<string, string> })
```

- [ ] **Step 1: Add the model.** `ApiToken` with `id` cuid, `userId` plus `user` (`onDelete: Cascade`), `name @db.VarChar(50)`, `tokenHash @unique @db.VarChar(64)`, `preview @db.VarChar(8)`, `createdAt @default(now())`, `expiresAt`, `lastUsedAt?`, `revokedAt?`, `@@index([userId])`; and `apiTokens ApiToken[]` on `User`. Then write the migration by comparing with the local test database (`prisma migrate dev` refuses to run without a terminal):

```bash
DB=postgresql://postgres:postgres@127.0.0.1:5433/issue_tracker_test
mkdir -p prisma/migrations/20261228120000_api_tokens
PRISMA_HIDE_UPDATE_MESSAGE=1 node node_modules/prisma/build/index.js migrate diff \
  --from-url "$DB" --to-schema-datamodel prisma/schema.prisma --script \
  > prisma/migrations/20261228120000_api_tokens/migration.sql
node node_modules/prisma/build/index.js generate
```
Expected: the SQL has one `CREATE TABLE "ApiToken"`, two indexes and one foreign key, and nothing else.

- [ ] **Step 2: Write the failing tests** in `test/apiTokenAuth.test.ts`, calling `GET /api/me` and `GET /api/groups` with `headers: { authorization: "Bearer " + raw }`:

| Test | Assertion |
|---|---|
| a valid token | `200`, `{ user: { id, name, email }, expiresAt: <ISO> }`, exactly those keys |
| a session on `/api/me` | `200`, `expiresAt: null` |
| the token wins over the cookie | `signInAs(owner)` + `member`'s token gives `member` |
| a bad token does not fall back to the cookie | `signInAs(owner)` + `Bearer trk_nope` gives `401` |
| unknown, expired, revoked | all three `401` with deep-equal bodies |
| `bearer` in lower case | `200` |
| another bearer scheme value (`Bearer abc`) | ignored; the session is used |
| the database holds no raw token | the row's `tokenHash` equals `hashToken(raw)`; `JSON.stringify(row)` does not contain `raw` |
| demo user's token | `200` with `DEMO_ENABLED=true`, `401` with `""` (stub as in `test/demoGuards.test.ts`) |
| `lastUsedAt` | set on first use; unchanged when it is 30 s old; updated when it is 61 s old |
| outsider's token on `GET /api/groups/[groupId]/members` | `404` |
| a comment by token | `201`, and `runAfter()` publishes as for a session |
| a comment by token with `attachmentIds: []` or `["x"]` | `403` |
| `PATCH` status `CLOSED` by token | `200`, one `IssueChange` with `actorId` of the token's user |

- [ ] **Step 3: Write the route walk** in `test/apiTokenRoutes.test.ts`. Find every `route.ts` below `app/api` with `readdirSync` (as `test/darkMode.test.ts` does), skip `auth/[...nextauth]` and `cron/` by name, load each with `await import(pathToFileURL(path.resolve(file)).href)` (checked: works on Windows with the `@/` alias), and call each exported `GET`, `POST`, `PUT`, `PATCH`, `DELETE` with a valid token, **a signed-in session**, body `{}`, and every `[param]` set to `"999999"`. The session matters: without it, a closed handler would answer `401` for the wrong reason.

```ts
const OPEN = [
  "GET /api/groups",
  "GET /api/groups/[groupId]/labels",
  "GET /api/groups/[groupId]/members",
  "GET /api/issue/[id]/activity",
  "GET /api/me",
  "PATCH /api/issue/[id]",
  "POST /api/issue",
  "POST /api/issue/[id]/comments",
]; // Task 2 adds GET /api/issue and GET /api/issue/[id]
expect(acceptedToken.sort()).toEqual([...OPEN].sort()); // every handler that did not answer 401
```

- [ ] **Step 4: Run both** with `npx vitest run test/apiTokenAuth.test.ts test/apiTokenRoutes.test.ts`. Expected: FAIL, missing modules.

- [ ] **Step 5: Implement.**
  - `apiRoute`: a request is a token request when `authorization` matches `/^bearer\s+trk_/i`; the token is everything after the scheme. In the existing `try`: not opted in → `AccessError(401, "API tokens can't be used here")`; `authenticateApiToken` returns null → `AccessError(401, "Invalid or expired token")`; otherwise run the handler inside `AsyncLocalStorage<TokenAuth>.run(auth, …)`.
  - `getCurrentUser` returns `getTokenAuth()?.user` first. Do this **outside** React's `cache`, which keeps wrapping only the session read.
  - `authenticateApiToken` finds by hash, selects the four `CurrentUser` fields, and returns null when missing, revoked, `expiresAt <= now`, or demo user with the demo off. It writes `lastUsedAt` with an `updateMany` whose `where` repeats the one-minute condition, so parallel requests write once.
  - `GET /api/me` returns only `id`, `name`, `email` of the user.
  - Opt in exactly the handlers in `OPEN`. In the comments route: `if (getTokenAuth() && attachmentIds) throw new AccessError(403, "API tokens can't attach files")`.

- [ ] **Step 6: Run** `npm test && npm run typecheck && npm run lint`. Expected: all pass.
- [ ] **Step 7: Commit** `feat: add personal access tokens with per-route opt-in`.

---

### Task 2: Read routes for issues

**Files:**
- Create: `lib/issueApiConstants.ts`, `lib/issueRead.ts`
- Modify: `app/api/issue/route.ts`, `app/api/issue/[id]/route.ts`, `app/validationSchema.ts`, `lib/issueQuery.ts` (export `SORT_FIELDS`, `DIRECTIONS`), `test/apiTokenRoutes.test.ts`
- Test: `test/issueRead.test.ts`

**Interfaces**
- Consumes: `apiRoute(…, { allowToken: true })`, `createToken`; existing `issueWhere(groupId, filter, { currentUserId })`, `issueOrderBy(orderBy, dir)`.
- Produces:
```ts
// lib/issueApiConstants.ts
DEFAULT_ISSUE_LIMIT = 20; MAX_ISSUE_LIMIT = 50; MAX_ISSUE_PAGE = 1_000_000;  // keeps `skip` in range
// lib/issueRead.ts
type IssueUser = { id: string; name: string | null; email: string | null; image: string | null };
type IssueDto = { id: number; groupId: number; title: string; description: string; status: Status; priority: Priority;
  dueDate: string | null /* YYYY-MM-DD */; labels: LabelDto[]; author: IssueUser; assignee: IssueUser | null;
  createdAt: string; updatedAt: string };
type IssueListItem = Omit<IssueDto, "description">;
listIssues(groupId: number, query: IssueApiQuery, currentUserId: string): Promise<{ issues: IssueListItem[]; total: number; page: number; limit: number }>
readIssue(id: number): Promise<IssueDto | null>
// app/validationSchema.ts
issueApiQuerySchema; type IssueApiQuery = z.infer<typeof issueApiQuerySchema>
```

- [ ] **Step 1: Write the failing tests** in `test/issueRead.test.ts` (use `call(GET, { query: "?groupId=…" })`; run the first group with a token, too):
  - `GET /api/issue`: no session → `401`; outsider → `404`; no `groupId` → `400`.
  - Defaults: 21 issues give 20 rows, `total: 21, page: 1, limit: 20`, newest first; `page=2` gives 1 row; `page=9` gives `[]` with `total: 21`.
  - Each filter narrows: `status=OPEN`, `priority=HIGH`, `assignee=me`, `assignee=unassigned`, `assignee=<member id>`, `label=<id>`, `due=overdue`, `q=login`; `orderBy=title&dir=asc` sorts.
  - `400` for each of: `status=DONE`, `status=`, `priority=URGENT`, `due=later`, `assignee=`, `assignee=<outsider id>`, `label=abc`, `label=<other group's label>`, `q=%20`, `q=<101 letters>`, `q=a%00`, `orderBy=password`, `dir=up`, `page=0`, `page=1000001`, `limit=0`, `limit=51`, `assigned=me` (unknown name), `status=OPEN&status=CLOSED` (repeated).
  - A list row has no `description` key. `Object.keys(row.author).sort()` is `["email","id","image","name"]`.
  - `GET /api/issue/[id]`: the full `IssueDto` with `dueDate: "2026-12-30"` and sorted labels; outsider and unknown id → `404`.
- [ ] **Step 2: Run** `npx vitest run test/issueRead.test.ts`. Expected: FAIL, `GET` is not exported.
- [ ] **Step 3: Implement.** The schema is a `.strict()` object over strings, using `parseId` for ids. In the route: `requireUser()`, refuse a repeated name (compare `searchParams.size` with the number of distinct keys), parse, `requireMembership(groupId)`, then check that the label is in the group and that an assignee other than `me` / `UNASSIGNED_VALUE` is a member. Messages: `Unknown label`, `Unknown assignee`. Count and page in one `Promise.all`.
- [ ] **Step 4:** Opt both `GET`s in and add them to `OPEN` in the route walk.
- [ ] **Step 5: Run** `npm test && npm run typecheck && npm run lint`. Expected: all pass.
- [ ] **Step 6: Commit** `feat: add read routes for issues`.

---

### Task 3: Token management routes

**Files:**
- Create: `app/api/tokens/route.ts`, `app/api/tokens/[id]/route.ts`
- Modify: `app/validationSchema.ts`, `lib/apiTokens.ts`
- Test: `test/apiTokens.test.ts`

**Interfaces — Produces:**
```ts
// app/validationSchema.ts
createTokenSchema // { name: text("Name", MAX_TOKEN_NAME_LENGTH), expiresInDays: 30 | 90 | 365, default 90 }
// lib/apiTokens.ts
tokenState(token: { expiresAt: Date; revokedAt: Date | null }, now?: Date): TokenState  // revoked wins over expired
toApiTokenDto(row: ApiToken, now?: Date): ApiTokenDto
listApiTokens(userId: string, now?: Date): Promise<ApiTokenDto[]>                       // newest first
// GET /api/tokens → { tokens }   POST → 201 { token: ApiTokenDto, secret: string }   DELETE /api/tokens/[id] → { token }
```

- [ ] **Step 1: Write the failing tests:**
  - `POST` returns a `secret` matching `/^trk_[A-Za-z0-9_-]{43}$/`, `token.preview === secret.slice(0, 8)`, an `expiresAt` 90 days away by default and 30 when asked, and `Cache-Control: no-store`. The secret then works on `GET /api/me`.
  - `400` for an empty name, 51 letters, a NUL, and `expiresInDays: 31`.
  - `GET` lists only the caller's tokens, contains neither `tokenHash` nor the secret, and reports `active`, `expired`, `revoked` (a token both expired and revoked is `revoked`).
  - `DELETE` returns state `revoked`; the token then gets `401` on `/api/me`; the row still exists; a second `DELETE` is `200` and keeps the first `revokedAt`; another user's id, an unknown id and an id with a NUL are `404`.
  - The 11th active token is `409` with `You can have 10 active tokens. Revoke one first.`; two parallel `POST`s at 9 active give `[201, 409]`; expired and revoked tokens do not count.
  - The demo user gets `403` with `API tokens are turned off in the demo.`
  - Signed out: `401` on all three.
- [ ] **Step 2: Run** `npx vitest run test/apiTokens.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Do not opt in. Count and insert in one transaction after locking the user's row with `SELECT "id" FROM "users" WHERE "id" = … FOR NO KEY UPDATE`, as in the presign route.
- [ ] **Step 4: Run** `npm test && npm run typecheck && npm run lint`. Expected: all pass, and the route walk still equals `OPEN`.
- [ ] **Step 5: Commit** `feat: add routes to create, list and revoke tokens`.

---

### Task 4: Token page

**Files:**
- Create: `app/settings/tokens/page.tsx`, `app/settings/tokens/_components/TokenForm.tsx`, `app/settings/tokens/_components/TokenList.tsx`, `e2e/session.ts`
- Modify: `proxy.ts`, `app/NavBar.tsx`, `playwright.config.ts`
- Test: `e2e/tokens.spec.ts`

**Interfaces**
- Consumes: Task 3 routes, `listApiTokens`, `ApiTokenDto`.
- Produces: `e2e/session.ts` with `authSecret(): string` (the `NEXTAUTH_SECRET || "e2e-secret-of-at-least-32-letters-long"` rule, moved out of `playwright.config.ts`, which now calls it) and `signInAsTestUser(context: BrowserContext, name: string): Promise<User>`. The latter upserts `<name>@test.dev` with a `PrismaClient` on `process.env.TEST_DATABASE_URL`, deletes that user's tokens, and adds cookie `next-auth.session-token` made with `jwt.encode`, as `scripts/dev-login.mjs` does.

- [ ] **Step 1: Write the failing E2E tests:**

```ts
test("create, use and revoke a token", async ({ page, context, request }) => {
  await signInAsTestUser(context, "trk-e2e");
  await page.goto("/dashboard/groups");
  await page.getByRole("button", { name: "Account" }).click();
  await page.getByRole("menuitem", { name: "API tokens" }).click();
  await page.getByLabel("Name").fill("Laptop");
  await page.getByRole("button", { name: "Create token" }).click();
  const secret = await page.getByLabel("New token").inputValue();
  await expect(page.getByText("trk login")).toBeVisible();
  const me = () => request.get("/api/me", { headers: { authorization: `Bearer ${secret}` } });
  expect((await me()).status()).toBe(200);
  await page.reload(); // the secret is shown once
  await expect(page.getByLabel("New token")).toHaveCount(0);
  await page.getByRole("button", { name: "Revoke Laptop" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Revoke" }).click();
  await expect(page.getByText("Revoked", { exact: true })).toBeVisible();
  expect((await me()).status()).toBe(401);
});
// "the demo user sees why tokens are off": signInAsDemo, goto /settings/tokens,
//   text "API tokens are turned off in the demo." visible, no "Create token" button.
// "signed out, the page redirects home": URL matches /\/($|\?)/.
```

- [ ] **Step 2: Run** the build, then `npx playwright test e2e/tokens.spec.ts` with `DATABASE_URL` and `DIRECT_URL` set as in Environment. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - The page is a server component: `guardPage(requireUser())`, metadata title `Issue Tracker | API tokens`, two `Panel`s ("Create a token", "Your tokens"). The demo user gets the callout in place of the form.
  - `TokenForm` follows `InviteForm.tsx` (react-hook-form, `zodResolver`, `apiErrorMessage`). Lifetime is a Radix `Select` with "30 days", "90 days", "365 days". After creating, show a read-only text field labelled "New token", a "Copy token" button, "Copy it now. You won't see it again.", and "Run `trk login` and paste it."; then `router.refresh()`. The secret lives only in component state.
  - `TokenList`: name, preview followed by `…`, created, expires, last used ("Never used" when null), and a state badge "Active" / "Expired" / "Revoked". Only active rows have a "Revoke" button (`aria-label` `Revoke <name>`), using `ConfirmDialog` with `confirmLabel="Revoke"` and `router.refresh()`. Empty: "No tokens yet".
  - Add `"/settings/:path*"` to the `proxy.ts` matcher, and an "API tokens" `DropdownMenu.Item asChild` with a `Link` above "Log out".
- [ ] **Step 4: Run** the full E2E command, then `npm test && npm run typecheck && npm run lint`. Expected: all pass. Look at the page once at phone width and in dark mode.
- [ ] **Step 5: Commit** `feat: add a page to manage api tokens`.

---

### Task 5: Go module, config and API client

**Files:**
- Create: `cli/go.mod` (module `github.com/duynhannguyen/issue-tracker/cli`, `go 1.26.0`), `cli/internal/config/config.go`, `cli/internal/api/client.go`, `cli/internal/api/types.go`
- Modify: `.gitignore`
- Test: `config_test.go`, `client_test.go` next to them

**Interfaces — Produces:**
```go
// config
const DefaultURL = "https://issue-tracker-rose.vercel.app"
type File struct { URL, Token, DefaultGroup string }      // JSON: url, token, defaultGroup (a group id)
type Settings struct { URL, Token, Group string }
func NormalizeURL(raw string) (string, error)             // returns scheme://host[:port]
func Load(path string) (File, error)                      // a missing file is an empty File
func (f File) Save(path string) error                     // dir 0700, file 0600, temp file + rename
func Resolve(f File, getenv func(string) string) (Settings, error)

// api — every method also returns the server's bytes, for --json and MCP
type Error struct { Status int; Message string }           // implements error
func New(baseURL, token, version string) *Client
func (c *Client) Me(ctx) (Me, json.RawMessage, error)
func (c *Client) Groups(ctx) ([]Group, json.RawMessage, error)
func (c *Client) Members(ctx, groupID int) ([]Member, json.RawMessage, error)
func (c *Client) Labels(ctx, groupID int) ([]Label, json.RawMessage, error)
func (c *Client) ListIssues(ctx, q url.Values) (IssuePage, json.RawMessage, error)
func (c *Client) Issue(ctx, id int) (Issue, json.RawMessage, error)
func (c *Client) Activity(ctx, id int) (Activity, json.RawMessage, error)   // asks for limit=500, the server's maximum
func (c *Client) CreateIssue(ctx, fields map[string]any) (Issue, json.RawMessage, error)
func (c *Client) UpdateIssue(ctx, id int, fields map[string]any) (Issue, json.RawMessage, error)
func (c *Client) AddComment(ctx, id int, body string) (Comment, json.RawMessage, error)
```
Types mirror the DTOs of Tasks 1-2 and `lib/activity.ts` (`ActivityItem` is one struct with the fields of both kinds). Nullable text is `string` (JSON `null` becomes `""`); `Issue.Assignee` is `*User`. `POST` and `PATCH` answer a raw Prisma row: no `labels`/`author`, and `dueDate` is a full timestamp.

- [ ] **Step 1: Write failing config tests** (table):
  - `NormalizeURL`: `https://X.dev/` → `https://x.dev`; `http://localhost:3000` and `http://127.0.0.1:3000` pass; errors for `http://x.dev`, `http://localhost.evil.dev`, `ftp://x.dev`, `https://u:p@x.dev`, `https://x.dev/app`, `x.dev`, `""`.
  - `Resolve`: empty file → `DefaultURL`, no token; saved values are used; each environment variable wins; **`TRK_URL` different from the saved URL → saved token and saved group are not used**; the same URL with a trailing slash still uses them; different `TRK_URL` plus `TRK_TOKEN` → that token.
  - `Save` then `Load` round-trips; broken JSON is an error naming the path.
- [ ] **Step 2: Write failing client tests** with `httptest`: sends `Authorization: Bearer …` and `User-Agent: trk/<version>`; `{ "error": "Not found" }` with 404 → `Error{404, "Not found"}`; an empty token → `Error{401, …}` naming `trk login` **with no request sent**; a 302 to a second server → an error naming the host, and the second server gets **zero** requests; a 502 HTML page on `GET` → `The server answered 502`; the same on `POST`, and a timeout on `POST`, add `The change may have been saved. Check before you try again.`; one failed `POST` makes exactly one request; no error text contains the token.
- [ ] **Step 3: Run** `go -C cli test ./...`. Expected: FAIL to build.
- [ ] **Step 4: Implement.** `http.Client{Timeout: 60 * time.Second}` with `CheckRedirect` returning `http.ErrUseLastResponse`; any 3xx is an error. Keep the timeout a field, so that a test can shorten it. Add `/cli/*.exe` and `/cli/dist/` to `.gitignore`.
- [ ] **Step 5: Run** `go -C cli vet ./... && go -C cli test ./...`. Expected: PASS.
- [ ] **Step 6: Commit** `feat: add trk config and api client`.

---

### Task 6: Use cases shared by the CLI and MCP

**Files:**
- Create: `cli/internal/core/service.go`, `cli/internal/core/resolve.go`, `cli/internal/fakeapi/fakeapi.go`
- Test: `cli/internal/core/service_test.go`, `cli/internal/core/resolve_test.go`

**Interfaces**
- Consumes: `api.Client` from Task 5.
- Produces:
```go
type Service struct { API *api.Client; DefaultGroup string }
type UsageError struct { Message string }                       // bad input, found before any request
type PartialCreateError struct { Issue api.Issue; Raw json.RawMessage; Err error }

func (s *Service) ResolveGroup(ctx, ref string) (api.Group, error)            // "" means DefaultGroup
func (s *Service) ListIssues(ctx, in ListInput) (api.IssuePage, json.RawMessage, error)
func (s *Service) ViewIssue(ctx, id int) (IssueView, json.RawMessage, error)   // raw: {"issue":…,"activity":…}
func (s *Service) CreateIssue(ctx, in CreateInput) (api.Issue, json.RawMessage, error)
func (s *Service) EditIssue(ctx, id int, in EditInput) (api.Issue, json.RawMessage, error)

type IssueView struct { Issue api.Issue; Activity api.Activity }
type ListInput struct { Group, Status, Priority, Assignee, Label, Due, Search string; Page, Limit int }  // zero = not given
type CreateInput struct { Group, Title, Body, Priority, Assignee, Due string; Labels []string }
type EditInput struct { Title, Body, Status, Priority, Assignee, Due *string; AddLabels, RemoveLabels []string } // Due "none" clears

// fakeapi: one group {3 "Web"}, one {4 "Mobile"}; in group 3, members Ana (OWNER, the caller) and Ben,
// labels {7 "Bug"}, {8 "Docs"}, and issue 12 with label 7. Answers like the real server.
func New(t *testing.T) *Server            // embeds *httptest.Server
func (s *Server) Requests() []Request     // Request{Method, Path string; Query url.Values; Body map[string]any}
func (s *Server) Fail(method, path string, status int, message string)
```

- [ ] **Step 1: Write failing resolve tests** (table): `"3"`, `"web"` and `"WEB"` → group 3; `""` with default `"4"` → group 4; `""` with no default → `UsageError` naming `trk use`; `"nope"` → an error listing `Web (3)` and `Mobile (4)`; two groups named "Web" → an error listing both ids. An id match wins over a name of the same digits. The same function serves labels. Assignee: `me`, `none`, `BEN@test.dev`, Ben's id; `"zoe"` → an error listing the members' emails.
- [ ] **Step 2: Write failing service tests**, asserting on `Requests()`:
  - List: `{Status:"in_progress", Priority:"high", Assignee:"none", Label:"bug", Due:"soon", Search:"x y"}` sends `status=IN_PROGRESS&priority=HIGH&assignee=unassigned&label=7&due=soon&q=x y&groupId=3`; `Assignee:"me"` sends `me`. Status `done` is a `UsageError` with no request.
  - Create: priority defaults to `MEDIUM`; labels become ids; without an assignee, or with `none`, there is one `POST` and no `PATCH`; with `ben`'s email there is a `POST`, then a `PATCH {assignedToUserId}`.
  - **Create with an unknown label or assignee sends no `POST`.**
  - Create where the `PATCH` fails with 403 → `*PartialCreateError` whose text has `#` plus the new id and the server's message.
  - Edit: only the given fields are sent; `Assignee:"none"` sends `null`; `Due:"none"` sends `null`; `AddLabels:["docs"], RemoveLabels:["bug"]` on issue 12 sends `labelIds: [8]`; the same label in both, and an edit with no fields, are `UsageError`s. The issue is read first only when a label or an assignee must be resolved.
- [ ] **Step 3: Run** `go -C cli test ./internal/core/`. Expected: FAIL to build.
- [ ] **Step 4: Implement**, resolving every name before the first write.
- [ ] **Step 5: Run** `go -C cli vet ./... && go -C cli test ./...`. Expected: PASS.
- [ ] **Step 6: Commit** `feat: add trk use cases and name resolution`.

---

### Task 7: CLI commands

**Files:**
- Create: `cli/main.go`, `cli/internal/cmd/{root,auth,groups,issue,input,output}.go`
- Test: `cli/internal/cmd/cmd_test.go`, `input_test.go`, `output_test.go`

**Interfaces**
- Consumes: `config`, `api`, `core`, `fakeapi`.
- Produces:
```go
type Env struct {
  Stdin io.Reader; Stdout, Stderr io.Writer
  Getenv func(string) string; ConfigPath, Version string
  StdinIsTerminal bool; ReadPassword func() (string, error)
}
func Run(ctx context.Context, args []string, env Env) int   // the exit code
func (a *app) newService() (*core.Service, error)           // loads config each time; Task 8 uses it
```
`main.go` has `var version = "dev"` (set by `-ldflags "-X main.version=…"`), builds `ConfigPath` from `os.UserConfigDir()` + `trk/config.json`, and uses `term.IsTerminal` / `term.ReadPassword`.

- [ ] **Step 1: Write failing command tests**, each through `Run` with a temp config and `fakeapi`: every command of the spec once in human form and once with `--json`. Plus:

| Case | Expected |
|---|---|
| `--json` success | stdout is the server's JSON, stderr empty |
| `--json` failure, also for an unknown flag | stderr is `{"error":"…"}`, stdout empty |
| exit codes | ok `0`; server 400/403/500 `1`; unknown flag, unknown command, `trk issue`, `trk issue nope`, missing `--title`, no body, `--body` with `--body-file`, `--mine` with `--assignee`, `--due` with `--no-due`, id `abc`, `--page 0` all `2`; no token or 401 `3`; 404 `4` |
| `login` with piped `trk_x\r\n` | calls `/api/me` with `trk_x`, saves URL and token |
| `login` with a refused token | exit `3`, the old config is unchanged |
| `login` with text that is not `trk_…` | exit `1`, no request, the text is not echoed |
| `login --url` to a new server | clears the saved default group |
| `logout` | removes token and default group, keeps the URL; says the token works until it is revoked at `<url>/settings/tokens` |
| `use web` | saves `"3"`; `issue list` then needs no `--group`; `groups` marks it with `*` |
| `use` while `TRK_URL` differs from the saved URL | exit `1`, config unchanged |
| `create` when the assign step fails | exit `1`, stderr has the new id; with `--json`, stdout has the created issue |
| `issue view 12` | title, fields, description, then comments with indented replies, and changes |
| `issue view`, `hasOlder: true` | says that older entries are not shown |
| `issue edit 12 --title ""` | the empty title is sent; the server decides |

- [ ] **Step 2: Write failing input and output tests:**

```go
// decodeText(b []byte) (string, error)
// "Sửa lỗi" as UTF-8, UTF-8 with BOM, UTF-16LE with BOM and UTF-16BE with BOM → "Sửa lỗi"
// []byte{0xff, 0x41} → error "the text is not valid UTF-8"
// clean(s string, multiline bool) string
// "a\x1b[31mb\x07\u009b\x7f" → "a[31mb"; multiline keeps \n and \t; a single-line field turns them into spaces
```
and a title holding `"\x1b]0;x\x07"` leaves no `0x1b` in the human output of `issue list` and `issue view`.

- [ ] **Step 3: Run** `go -C cli test ./internal/cmd/`. Expected: FAIL to build.
- [ ] **Step 4: Implement.**
  - Cobra with `SilenceUsage` and `SilenceErrors`. Wrap every `RunE` so that it first sets `started = true`: an error while `started` is false came from flags or arguments, so the code is `2`. Otherwise map `UsageError` → 2, `PartialCreateError` → 1, `api.Error` 401 → 3 and 404 → 4, anything else → 1.
  - `issue` is runnable with `cobra.NoArgs` and returns a `UsageError`; otherwise cobra prints help and exits 0 for `trk issue nope`.
  - Look for `--json` in the raw arguments for errors that happen before parsing.
  - Print JSON with `json.Indent`. Print tables with `text/tabwriter`; `issue list` columns: ID, STATUS, PRIORITY, ASSIGNEE, DUE, LABELS, TITLE, then `Page 1, 20 of 134 issues`. Show the first 10 characters of `dueDate`. After a write, print `Created issue #12` / `Updated issue #12` / `Commented on issue #12` and `<url>/issues/12`.
  - Every server string goes through `clean`, except with `--json`.
- [ ] **Step 5: Run** `go -C cli vet ./... && go -C cli test ./... && go -C cli build -o trk.exe . && ./cli/trk.exe version`. Expected: PASS; prints `trk dev`.
- [ ] **Step 6: Commit** `feat: add the trk command line`.

---

### Task 8: MCP server

**Files:**
- Create: `cli/internal/mcpserver/server.go`, `cli/internal/cmd/mcp.go`
- Test: `cli/internal/mcpserver/server_test.go`

**Interfaces**
- Consumes: `core.Service`, `app.newService`.
- Produces: `func New(version string, service func() (*core.Service, error)) *mcp.Server`

SDK facts, read from the v1.9.1 source: `mcp.AddTool[In, Out any](s, *mcp.Tool, func(ctx, *mcp.CallToolRequest, In) (*mcp.CallToolResult, Out, error))`; a returned Go error becomes a result with `IsError`; `Out = any` leaves out the output schema and a returned `json.RawMessage` becomes both `StructuredContent` and a JSON text block; field descriptions come from the `jsonschema:"…"` tag; a field without `omitempty` is required; unknown arguments are refused. `server.Run(ctx, &mcp.StdioTransport{})` uses the real stdin and stdout. Tests use `mcp.NewInMemoryTransports()` and must connect the server before the client.

| Tool | Input (required in bold) | Hints |
|---|---|---|
| `list_groups` | none | read-only |
| `list_members`, `list_labels` | `group` | read-only |
| `list_issues` | `group`, `status`, `priority`, `assignee`, `label`, `due`, `search`, `page`, `limit` | read-only |
| `get_issue` | **`id`** | read-only |
| `create_issue` | **`title`**, **`body`**, `group`, `priority`, `assignee`, `labels`, `due` | not destructive |
| `update_issue` | **`id`**, `title`, `body`, `status`, `priority`, `assignee`, `due` (pointers; `none` clears the last two), `add_labels`, `remove_labels` | idempotent |
| `add_comment` | **`id`**, **`body`** | not destructive |

Descriptions list the accepted values, and say that `group` is an id or a name as text and is optional when a default is set.

- [ ] **Step 1: Write failing tests** with an in-memory client and `fakeapi`: `ListTools` gives exactly these 8 names; each tool is called once and its structured content is the server's JSON; `list_issues` without `group` uses the default, and without a default the result has `IsError`; a server `403 {error: "You can't edit this issue"}` gives `IsError` with that text; without a token, the tool answers `IsError` naming `trk login`, and after the config is saved the same session succeeds; a failed assign step names the new issue id.
- [ ] **Step 2: Run** `go -C cli test ./internal/mcpserver/`. Expected: FAIL to build.
- [ ] **Step 3: Implement.** `trk mcp` prints nothing itself; a closed stdin is exit code `0`.
- [ ] **Step 4: Add a stdout test** in `server_test.go`: build the binary into `t.TempDir()`, connect with `mcp.CommandTransport`, with the config directory variables (`APPDATA`, `XDG_CONFIG_HOME`) pointing at a temp directory, and list the tools. A stray line on stdout breaks the session.
- [ ] **Step 5: Run** `go -C cli vet ./... && go -C cli test ./...`. Expected: PASS.
- [ ] **Step 6: Commit** `feat: add the trk mcp server`.

---

### Task 9: Release workflow, installer and docs

**Files:**
- Create: `.github/workflows/release-cli.yml`, `public/install.ps1`, `cli/installer_windows_test.go`, `docs/releasing-trk.md`
- Modify: `.github/workflows/ci.yml`, `README.md`

**Interfaces — Produces:** release assets `trk_windows_amd64.exe`, `trk_windows_arm64.exe` and `checksums.txt` (`sha256sum` format), read from `https://github.com/duynhannguyen/issue-tracker/releases/latest/download/`.

- [ ] **Step 1: Write the failing installer test.** An `httptest` server gives fake assets as `application/octet-stream`. Run the script the way users do, `Get-Content -Raw install.ps1 | Invoke-Expression`, in both `powershell` and `pwsh`, with `TRK_INSTALL_BASE_URL`, `TRK_INSTALL_DIR` and `TRK_INSTALL_ENV_KEY` set. The last one is a scratch key such as `HKCU:\Software\trk-install-test-<pid>`, removed in `t.Cleanup`: **the test must never touch the developer's real PATH.** Cases:
  - a fresh install writes the right bytes and adds the directory to `Path`;
  - a second run upgrades the file, and `Path` has the directory once;
  - `Path` with `%USERPROFILE%\bin` keeps that text and stays `REG_EXPAND_SZ`;
  - a wrong checksum exits non-zero, and an installed older `trk.exe` keeps its bytes;
  - 404 on `checksums.txt` prints `No trk release has been published yet`;
  - **the installed `trk.exe` is running** (install a copy of a small Go program that sleeps, and start it): the upgrade succeeds;
  - the script file is pure ASCII (PowerShell 5.1's `irm` decodes it as Latin-1).
- [ ] **Step 2: Run** `go -C cli test . -run Installer -v`. Expected: FAIL, no `install.ps1`.
- [ ] **Step 3: Write `public/install.ps1`.** One function, called at the end, with `$ErrorActionPreference = 'Stop'` and `$ProgressPreference = 'SilentlyContinue'` set inside it. Fail with `throw`, never `exit`, which would close the user's window. Choices that the tests do not show:
  - Turn on TLS 1.2. Architecture from `PROCESSOR_ARCHITEW6432`, else `PROCESSOR_ARCHITECTURE`; only `AMD64` and `ARM64` are accepted.
  - Save `checksums.txt` with `-OutFile` and read the file: in 5.1, `.Content` of an octet-stream is bytes. Hash with `[System.Security.Cryptography.SHA256]`, because `Get-FileHash` can fail to load when 5.1 is started from PowerShell 7.
  - Download to a temp directory and check before touching the install directory. A running file can be renamed but not replaced: rename `trk.exe` to `trk.exe.<guid>.old`, move the new one in, rename back on failure, and delete `*.old` files where possible.
  - Read `Path` with `DoNotExpandEnvironmentNames` and write it as `ExpandString`. Then `[Environment]::SetEnvironmentVariable('TRK_INSTALL_REFRESH', $null, 'User')`, which only tells Windows to read the variables again. Add the directory to `$env:Path` too.
  - End with the version and `Next: create a token at https://issue-tracker-rose.vercel.app/settings/tokens, then run: trk login`.
- [ ] **Step 4: Run** the installer test again. Expected: PASS in both shells.
- [ ] **Step 5: Write the workflows.**
  - `ci.yml`: a second job `cli` on `windows-latest`: `actions/checkout@v4`, `actions/setup-go@v7` with `go-version-file: cli/go.mod` and `cache-dependency-path: cli/go.sum`, then `go vet ./...` and `go test ./...` in `cli`.
  - `release-cli.yml`: on `push: tags: ["cli-v*"]`, `permissions: contents: write`, job `test` as above, then job `release` on `ubuntu-latest` with `working-directory: cli`: for both architectures `CGO_ENABLED=0 GOOS=windows GOARCH=$arch go build -trimpath -ldflags "-s -w -X main.version=${GITHUB_REF_NAME#cli-v}" -o dist/trk_windows_$arch.exe .`, `sha256sum *.exe > checksums.txt` inside `dist`, and `gh release create "$GITHUB_REF_NAME" dist/* --verify-tag --title "trk ${GITHUB_REF_NAME#cli-v}" --generate-notes --latest`, with `GH_TOKEN: ${{ github.token }}`.
  - Check both cross builds locally: `cd cli && CGO_ENABLED=0 GOOS=windows GOARCH=arm64 go build -o dist/trk_windows_arm64.exe .`, and the same for `amd64`.
- [ ] **Step 6: Write the docs.** README section "Use it from a terminal": install line, token page, `trk login`, `trk use`, a few commands, exit codes, environment variables, and the MCP client config:

```json
{ "mcpServers": { "trk": { "command": "trk", "args": ["mcp"] } } }
```
  Say that the binary is not signed, so Windows may warn, and that issue text an agent reads was written by other people. `docs/releasing-trk.md`, in Vietnamese like the other two releasing guides, holds the owner's steps in order: merge, production migration (additive, so it goes **before** the deploy; same method as `docs/releasing-foundation.md`), deploy, tag `cli-v0.1.0`, check `install.ps1` against the real release. Note that a later non-CLI release must not be marked "latest", because the installer follows it.
- [ ] **Step 7: Run** `npm run lint && go -C cli test ./...`. Expected: PASS.
- [ ] **Step 8: Commit** `feat: add the trk installer, release workflow and docs`.

---

### Task 10: Check it against the running app

No new files. Fix what this finds in the owning task's files, with a test, and commit each fix.

- [ ] **Step 1:** `npm run db:deploy` (reads `.env.development.local`, the local `issue_tracker`), then start `npm run dev` in the background. Values in `.env.development.local` win over `.env`, so the app uses the local database.
- [ ] **Step 2:** `npm run db:login ana` prints a cookie. With it (`curl -b "next-auth.session-token=…"`), `POST /api/groups` with `{"groupName":"trk check"}`, and `POST /api/tokens` with `{"name":"check"}`. Keep the secret in a shell variable.
- [ ] **Step 3:** Build `cli/trk.exe`. Set `APPDATA` to a temp directory for these commands, so that the owner's real config is not touched. Pipe the secret to `trk login --url http://localhost:3000`, then run `whoami`, `groups`, `use "trk check"`, `members`, `labels`, `issue create`, `list`, `view`, `edit --status closed`, `comment`, and `list --json`. Create one issue from a file that Windows PowerShell 5.1 wrote with `>` and Vietnamese text. Expected: exit code 0 each time; the web page `/issues/<id>` shows the same data and the history.
- [ ] **Step 4:** Revoke the token with `DELETE /api/tokens/<id>` and the cookie. `trk whoami` must exit with `3`.
- [ ] **Step 5:** `Invoke-RestMethod http://localhost:3000/install.ps1` returns the script as text. Running it with `TRK_INSTALL_DIR` and `TRK_INSTALL_ENV_KEY` pointing at scratch places must stop with `No trk release has been published yet`.
- [ ] **Step 6:** Stop the dev server, delete the group, and remove the temp files. Run every command of the Environment section one last time. Expected: all pass, and `git status --short` is empty.

## Left for the owner

Push and pull request, merge, production migration, tag `cli-v0.1.0`, and the check of `install.ps1` against the real release.
