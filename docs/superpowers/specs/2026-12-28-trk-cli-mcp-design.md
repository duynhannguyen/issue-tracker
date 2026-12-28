# `trk`: CLI and MCP server for Issue Tracker

Status: approved in conversation on 2026-12-28. Items marked *[Assistant call]* were
decided by the assistant; the owner can change them.

## Intent

A person or an AI agent can do daily issue work from a terminal, without opening the
web app. One binary, `trk`, is both the CLI and an MCP server (`trk mcp`, stdio).
Windows users install it with `irm https://issue-tracker-rose.vercel.app/install.ps1 | iex`.

## Goals

- List, view, create, edit and comment on issues (status, priority, assignee, labels,
  due date). "Task" and "issue" are the same thing; there is no new model.
- Personal access tokens, managed on a web page: create, list, **revoke**.
- Every change made with `trk` behaves like a web change: same validation, permissions,
  history, notifications, push and realtime `signal()`.

## Non-goals (v1)

Delete, bulk actions, attachments, reactions, group/label/member/invitation management,
browser (device-code) login, macOS/Linux installers, code signing, self-update,
a `task` model, rate limiting of the API.

## Anti-goals

- A token that can do more than the listed operations.
- A raw token stored in the database, written to logs, or sent over plain HTTP to a
  host that is not `localhost` / `127.0.0.1`.
- A second copy of business rules in Go. The server decides; the CLI only formats.

## Approaches

1. **Go binary (chosen).** Small (about 10 MB), starts fast, builds on the owner's
   machine. Cost: API types are written a second time in Go.
2. **TypeScript + `bun build --compile`.** Shares types with the web app. Cost: needs
   Bun, 60-100 MB binary.
3. **npm package.** Simplest to ship, but needs Node on the user's machine; the owner
   wants a binary with `install.ps1`.

The socket server is not used: it is a stateless relay and sleeps on the free plan.

## Server

### Token model and migration

`ApiToken`: `id`, `userId` (FK `User`, cascade delete), `name` (1-50), `tokenHash`
(unique, SHA-256 hex), `preview` (first 8 characters, for the list), `createdAt`,
`expiresAt`, `lastUsedAt?`, `revokedAt?`. One additive Prisma migration.

Token string: `trk_` + 32 random bytes, base64url.

### Authentication

- A request with `Authorization: Bearer trk_...` is authenticated by the token only.
  A session cookie on the same request is ignored.
- Token access is **opt-in per route handler**. The default is off. A bearer request
  to a handler that did not opt in gets `401`. A new route is therefore closed to tokens.
- Unknown, expired or revoked token: `401` with the same message for all three.
- A token of the demo user is refused when the demo is turned off.
- `lastUsedAt` is updated at most once per minute. *[Assistant call]*
- `proxy.ts` does not cover `/api`, and cron routes (their own bearer secret) do not
  change.

### Handlers open to tokens

| Method and path | Note |
|---|---|
| `GET /api/me` | new: `{ user: { id, name, email }, expiresAt }` |
| `GET /api/groups` | existing |
| `GET /api/groups/[groupId]/members` | existing |
| `GET /api/groups/[groupId]/labels` | existing |
| `GET /api/issue` | new |
| `GET /api/issue/[id]` | new |
| `GET /api/issue/[id]/activity` | existing (comments and history) |
| `POST /api/issue` | existing |
| `PATCH /api/issue/[id]` | existing |
| `POST /api/issue/[id]/comments` | existing; a token request with `attachmentIds` gets `403` |

Membership and permission checks do not change. A `PATCH` can set any status, including
`CLOSED`.

### New read routes

- `GET /api/issue?groupId=&status=&priority=&assignee=&label=&due=&q=&orderBy=&dir=&page=&limit=`
  returns `{ issues, total, page, limit }`. `groupId` is required. It reuses
  `issueWhere` and `issueOrderBy` from `lib/issueQuery.ts`. `assignee` takes `me`,
  the unassigned value, or a user id. `limit` is 1-50, default 20. A filter value that
  the server does not know gets `400`, so that an agent never reads an unfiltered list
  by mistake. *[Assistant call]*
- `GET /api/issue/[id]` returns `{ issue }` with title, description, status, priority,
  due date, labels, author, assignee, timestamps and `groupId`.

Both select explicit user fields (`id`, `name`, `email`, `image`). Never return a whole
`User` row.

### Token page

- Path `/settings/tokens`, signed-in users only (add it to the `proxy.ts` matcher),
  linked from the navigation bar.
- Create: name plus lifetime 30, 90 (default) or 365 days. The raw token is shown
  **once**, with a copy button and the text `trk login`.
- List: name, preview, created, expires, last used, state (active, expired, revoked).
- **Revoke**: button with a confirm dialog. It takes effect on the next request.
  Revoked tokens stay in the list.
- At most 10 active tokens per user. *[Assistant call]*
- The demo user cannot create tokens (`403`, and the page says why), because the demo
  account is public. *[Assistant call]*
- Routes: `GET /api/tokens`, `POST /api/tokens`, `DELETE /api/tokens/[id]` (sets
  `revokedAt`). Session cookie only, never a token. Another user's token id gets `404`.
- Follows the existing theme and the dark mode guard (`test/darkMode.test.ts`).

## CLI (`cli/`, own `go.mod`)

```text
trk login [--url URL] | logout | whoami | version
trk groups
trk use <group>                      default group (id or name)
trk members | labels        [--group G]
trk issue list              [--group G] [--status S] [--priority P] [--mine]
                            [--assignee A] [--label L] [--due overdue|soon|none]
                            [--search TEXT] [--page N] [--limit N]
trk issue view <id>         (issue plus its comments and history)
trk issue create            --title T (--body TEXT | --body - | --body-file F)
                            [--group G] [--priority P] [--assignee A]
                            [--label L]... [--due YYYY-MM-DD]
trk issue edit <id>         [--title] [--body|--body-file] [--status] [--priority]
                            [--assignee A|none] [--add-label L]... [--remove-label L]...
                            [--due DATE | --no-due]
trk issue comment <id>      (--body TEXT | --body - | --body-file F)
trk mcp
```

- `G`, `L`: id or name (case-insensitive). `A`: `me`, `none`, email or user id. A name
  that matches nothing or more than one thing is an error that lists the choices.
- `--status`: `open`, `in_progress`, `closed`. `--priority`: `low`, `medium`, `high`.
- Create needs a body because the server requires a description. Priority defaults to
  `medium`. The server cannot set an assignee on create, so `--assignee` does a `PATCH`
  after the `POST`; if that fails, the CLI prints the new issue id and exits non-zero.
- `--add-label` / `--remove-label` read the current labels and send the new set.
- Every command takes `--json` (server-shaped JSON on stdout; errors as
  `{"error": "..."}` on stderr). No command prompts except `login`, which reads the
  token from a hidden prompt or from stdin when stdin is not a terminal. The token is
  never a command-line argument.
- Exit codes: `0` ok, `1` other error, `2` bad usage, `3` not signed in (401),
  `4` not found (404).
- Config: `%APPDATA%\trk\config.json` (URL, token, default group), through
  `os.UserConfigDir()`. `TRK_TOKEN`, `TRK_URL` and `TRK_GROUP` override it.
- Default URL: `https://issue-tracker-rose.vercel.app`. A saved token is sent only to
  the URL it was saved with: if `TRK_URL` differs, only `TRK_TOKEN` is used.
  Redirects to another host are not followed with the token.
- HTTP timeout 60 seconds. No automatic retry of writes.

## MCP (`trk mcp`)

Official Go SDK (`github.com/modelcontextprotocol/go-sdk`), stdio. Same config and same
API client as the CLI. Tools: `list_groups`, `list_members`, `list_labels`,
`list_issues`, `get_issue`, `create_issue`, `update_issue`, `add_comment`. `group` is
optional when a default is set. Tool errors carry the server message. Nothing but the
protocol is written to stdout. Issue text is returned as data in result fields.

## Release and install

- CI: a job runs `go vet` and `go test` for `cli/`.
- A workflow on tag `cli-v*` builds `windows/amd64` and `windows/arm64`, writes
  `checksums.txt` and creates a GitHub Release with the assets.
- `public/install.ps1`: picks the architecture, downloads from the latest release,
  checks SHA-256, installs to `%LOCALAPPDATA%\Programs\trk`, adds it to the user `PATH`
  once, and prints the next step. Works in Windows PowerShell 5.1 and PowerShell 7.
  Re-running it upgrades. A failed checksum installs nothing.
- README: install, token, commands, MCP client config.

## Testing

- Server (vitest, existing test database): token create/list/revoke; expired, revoked
  and unknown tokens; **every route handler that did not opt in refuses a token** (one
  test that walks `app/api`; `auth/[...nextauth]` and the cron routes are exempt by name); membership checks with a token; new read routes.
- E2E (Playwright): create a token on the page, call the API with it, revoke it, get 401.
  The demo user cannot create tokens, so this test signs in as a non-demo user with a
  minted session cookie, as `scripts/dev-login.mjs` does.
- Go: table tests against `httptest` for each command, name resolution, config rules,
  exit codes; an MCP test that lists and calls tools in memory.
- Manual: build `trk.exe` and run it against the local app with a real token.

## Order of work

1. Server: model, auth, read routes. 2. Token page. 3. CLI. 4. MCP.
5. Release workflow, `install.ps1`, docs.

## Constraints

- Branch `feat/trk-cli`, cut from `feat/labels-due-bulk` (not yet in `main`).
- **Never run a migration against `.env` (production Neon).** Use local Postgres via
  `.env.development.local` / `.env.test.local`.
- Keep the existing architecture rules: `lib/permissions.ts` stays pure,
  `lib/access.ts` stays the only access gate, limits live in `lib/*Constants.ts`.

## Left for the owner (not done by the implementer)

Push and pull request, merge, production migration, tag `cli-v0.1.0`, and the check of
`install.ps1` against the real release. Until a release exists, `install.ps1` stops
with a clear message.

## Left to the builder

Internal Go package layout, CLI flag library (standard library or cobra), exact table
layout of human output, where the opt-in flag lives in `apiRoute` / `lib/access.ts`.
