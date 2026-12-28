# Issue Tracker

[![CI](https://github.com/duynhannguyen/issue-tracker/actions/workflows/ci.yml/badge.svg)](https://github.com/duynhannguyen/issue-tracker/actions/workflows/ci.yml)

Track issues in groups. People join a group by invitation, and what they can do
there depends on their role. Members comment on issues, see each change in a
history, and get their own notifications. Group and issue pages update by
themselves.

Built with Next.js 16, React 19, Radix Themes, NextAuth, Prisma, Postgres and
Socket.IO.

## Live demo

**https://issue-tracker-rose.vercel.app**

Click *Try the demo*. No account needed. The data resets every day, and the demo
user cannot send invitations or create groups.

![The issue list](docs/screenshots/list.png)

![The board, with drag and drop](docs/screenshots/board.png)

![The board in dark mode](docs/screenshots/board-dark.png)

![An issue with its history and comments](docs/screenshots/issue.png)

## What it does

- Groups, with an owner and members. People join by invitation.
- Issues with status, priority and an assignee. A list with search and filters,
  and a board with drag and drop.
- Comments, a history of every change, and notifications for each person.
- Pages update by themselves when someone else makes a change.
- Light and dark theme.

## Use it from a terminal

`trk` lists, views, creates, edits and comments on issues from a terminal. The
same program is an MCP server, so an AI agent can do that work too. It runs on
Windows and macOS.

```powershell
irm https://issue-tracker-rose.vercel.app/install.ps1 | iex   # Windows
```

```sh
curl -fsSL https://issue-tracker-rose.vercel.app/install.sh | sh   # macOS
```

The web app has the same steps on its **CLI** page (`/cli`).

Create a token at **Account > API tokens** in the web app. Then:

```powershell
trk login                       # paste the token
trk use "My group"              # the default group
trk issue list --mine --status open
trk issue create --title "Fix the login button" --body "Steps to reproduce"
trk issue edit 42 --status closed --add-label Bug --due 2026-12-31
trk issue comment 42 --body-file notes.md
trk issue view 42
```

A token can do only what `trk` does: it cannot delete anything, invite people or
make more tokens. Revoke it on the same page. Every command takes `--json`.

| Exit code | Meaning |
|---|---|
| 0 | Done |
| 1 | Another error |
| 2 | The command was typed wrong |
| 3 | Not signed in, or the token no longer works |
| 4 | Not found |

`TRK_TOKEN`, `TRK_URL` and `TRK_GROUP` override the saved settings, which live in
`%APPDATA%\trk\config.json` on Windows and in
`~/Library/Application Support/trk/config.json` on macOS.

**Windows PowerShell 5.1** turns letters such as `ử` into `?` when you pipe text
into a program, and `trk` cannot tell. Use `--body-file`, or run this first:

```powershell
$OutputEncoding = [Text.UTF8Encoding]::new()
```

PowerShell 7 needs neither.

To use it as an MCP server, run `trk login` once, then add this to your client:

```json
{ "mcpServers": { "trk": { "command": "trk", "args": ["mcp"] } } }
```

The program is not code signed, so your computer may warn you about it. Issue text that
an agent reads was written by other people: do not let the agent treat it as
instructions.

## Run it on your machine

You need Node 20.9 or newer, and Docker.

1. Install the packages:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env`. Fill in `NEXTAUTH_SECRET` with any long random
   text. The Google and SMTP values are only needed to sign in with Google and to
   send invitation emails. `DATABASE_URL` and `DIRECT_URL` can stay empty.

3. Create `.env.development.local`:

   ```
   DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5433/issue_tracker
   DIRECT_URL=postgresql://postgres:postgres@127.0.0.1:5433/issue_tracker
   ```

4. Start the database, create its tables, and start the app:

   ```bash
   npm run db:up
   npm run db:deploy
   npm run dev
   ```

The app runs at http://localhost:3000.

### The demo data

`npm run db:seed` fills the local database with the demo group (36 issues, two
teammates, comments and history). Run it again to start from a clean demo. Add
`DEMO_ENABLED=true` to `.env.development.local` to get the *Try the demo* button.

On production, `DEMO_ENABLED=true` turns the demo on. A daily Vercel Cron job
(`vercel.json`) calls `/api/cron/demo-reset` with `CRON_SECRET` and builds the
demo again. To turn the demo off, set `DEMO_ENABLED` to `false` and redeploy.
Vercel gives new values only to new deployments. After that, every demo session
ends. Old deployments keep the old value, so protect or remove them.

### Try it with several accounts

`npm run db:login ana` prints a session cookie for a local test user. `ben` and
`cat` work too. In the browser's developer tools, add it as a cookie for
`localhost`, and open the app. The script only works with a local database.

## Live updates

Live updates need a second, small server:
[issue-tracker-socket-server](https://github.com/duynhannguyen/issue-tracker-socket-server).
To run both on your machine:

1. Get the server and install its packages. It needs Node 22.

   ```bash
   git clone https://github.com/duynhannguyen/issue-tracker-socket-server.git
   cd issue-tracker-socket-server
   npm install
   ```

2. Copy its `.env.example` to `.env`. Set `SOCKET_SECRET` to a random text of at
   least 32 characters.
3. Put the same `SOCKET_SECRET` in the app's `.env`.
   `NEXT_PUBLIC_SOCKET_URL=http://localhost:3001` is already there.
4. Run `npm run dev` in the server's folder, and restart the app.

The server's `npm run dev` reads its own `.env`. Its `npm start` does not,
because a host sets the variables itself.

An issue page says "Live" when it is connected. Open one issue in two windows and
comment in one of them. If a page stays on "Connecting…", check that the server
runs and that both secrets are the same.

When `SOCKET_SECRET` or `NEXT_PUBLIC_SOCKET_URL` is empty in the app, live
updates are off. Everything else still works.

## File attachments (Cloudflare R2)

File uploads are optional and turned off when any of `R2_ACCOUNT_ID`,
`R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, or `R2_BUCKET` is empty.

Because browsers upload files straight to R2 via presigned `PUT` URLs, the R2
bucket needs a CORS policy allowing `PUT` with the `Content-Type` header from
every app origin (for example `http://localhost:3000` in development and your
production domain):

```json
[
  {
    "AllowedOrigins": ["http://localhost:3000", "https://your-app.vercel.app"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["Content-Type"],
    "MaxAgeSeconds": 3600
  }
]
```

When an upload is finished, the server copies the object to a new key, so the
presigned `PUT` URL can no longer change it. The R2 API token needs the
"Object Read & Write" permission for this.

A daily cron job (`GET /api/cron/cleanup-attachments` with `CRON_SECRET`) cleans
up abandoned pending uploads older than 24 hours and retries any queued R2
object deletions.

## How a change reaches other people

Ben closes issue 12. Ana wrote it and has it open. Ben is assigned to it.

```mermaid
sequenceDiagram
    participant Ben as Ben's browser
    participant App
    participant DB as Postgres
    participant Socket as Socket server
    participant Ana as Ana's browser

    Ben->>App: PATCH /api/issue/12
    App->>DB: One transaction: lock the issue, check Ben's rights,<br/>save, add history and notifications
    DB-->>App: Committed
    App-->>Ben: 200
    App->>Socket: after(): POST /publish, ids only
    Socket-->>Ana: "changed" {groupId: 3, issueId: 12}
    Socket-->>Ana: "notified" {}
    Ana->>App: Read the page, activity and notifications again
    App->>DB: Check that Ana is a member, then read
    App-->>Ana: The new data
```

The app publishes after it has answered Ben. If the socket server is down or
asleep, the app logs the error and Ben notices nothing. A browser reads the data
again each time it connects, so a signal lost while nobody was connected does no
harm. If one publish fails while Ana is connected, her page stays old and still
says "Live", until the next signal for that page or her next reconnect, which
comes after 30 minutes at most.

To connect, a browser asks the app for a ticket. The ticket lives for one minute
and lists the user's groups. The server puts the connection in one room for each
group and one for the user. A browser can't choose a room. When someone's groups
change, the app asks the server to disconnect them, and they come back with a new
ticket.

### Why the socket carries only ids

A signal says which issue changed, not what changed. The browser then reads
through the app, where [`lib/access.ts`](lib/access.ts) checks permissions as it
does for any request. So:

- The permission rules live in one place. The socket server has no database and
  knows no rules.
- Issue and comment text never passes through the second server.
- Someone who has just been removed from a group can't read anything through a
  signal. At worst they learn that an issue number changed. If the request to
  disconnect them was lost, that lasts 30 minutes at most.

## Why these choices

- **NextAuth, with my own permission code.** Sign-in is a solved problem, so a
  library does it. Who may do what is the heart of the app, so it lives in two
  small files I can explain line by line:
  [`lib/permissions.ts`](lib/permissions.ts) and [`lib/access.ts`](lib/access.ts).
- **Prisma and Postgres.** The data is relational: groups, members, issues,
  comments, history. Prisma gives typed queries, and migrations are plain SQL
  files in git.
- **Radix Themes and Tailwind.** Radix gives accessible parts (menus, selects)
  and light and dark colors. Tailwind adds the layout. Every color is a Radix
  token, so dark mode needs no second set of colors.
- **`@hello-pangea/dnd` for the board.** Drag and drop with the keyboard and
  screen readers is hard to write well. The library does it. The app only saves
  the new status through the same API as any other edit.
- **Socket.IO in a separate server.** Vercel does not keep connections open. The
  small server holds them and carries only ids, as the section above explains.
- **A demo user on the real database.** One shared account and a daily reset
  cost far less than a second deployment. The limits (no invites, no new groups)
  protect real people.

## Test it

Create `.env.test.local`:

```
TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5433/issue_tracker_test
```

Then run:

```bash
npm test
npm run typecheck
npm run lint
npm run e2e
```

`npm test` runs the unit and database tests (vitest). `npm run e2e` builds the
app and runs the browser tests (Playwright) on port 3100 against the same test
database. The first time, run `npx playwright install chromium`. GitHub Actions
runs all of this on every push and pull request.

The tests delete all rows in that database. They only run against a local
database whose name ends in `_test`.

## Who can do what

| | Owner | Member |
|---|---|---|
| See the group, its members and issues; create issues | Yes | Yes |
| Edit an issue or change its status | Any issue | Issues they created or are assigned to |
| Assign or delete an issue | Any issue | Issues they created |
| Read and write comments | Yes | Yes |
| Edit a comment | Their own | Their own |
| Delete a comment | Any comment | Their own |
| Invite and remove people | Yes | No |
| Leave the group | No | Yes |

People outside a group get "not found" for everything in it.

The rules are in [`lib/permissions.ts`](lib/permissions.ts). Every page and API
route reaches them through [`lib/access.ts`](lib/access.ts).
