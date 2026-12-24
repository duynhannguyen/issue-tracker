# Showcase: design

Part 4 of the roadmap. Approved on 2026-12-24.
Parts 1 to 3 are live on `main`.

## Why

The project is a portfolio piece for junior front-end and full-stack roles. A
recruiter spends a few minutes on it. The recruiter must be able to:

- try the app in seconds, with no Google account;
- see a group that already has real-looking work in it;
- trust that the code works (tests, CI);
- read in the README what the app does and why it is built this way.

The owner must be able to explain every part in an interview. Prefer small,
plain code over clever code.

## Goals

1. A "Try the demo" button that signs in as one shared demo user.
2. Seed data: a demo group with members, issues, comments, history and
   notifications. One code path seeds local, test and production.
3. A daily reset of the demo data on production.
4. E2E tests (Playwright) for the main flows.
5. CI on GitHub Actions: lint, typecheck, unit tests, build, E2E.
6. A README with a live-demo link, screenshots, features, a short architecture
   note and run-it-locally steps.

## Non-goals and anti-goals

- No sandbox per visitor. All visitors share one demo user and one demo group.
- No real email leaves the app from the demo user. A demo that sends mail to
  strangers is a failure even if it works.
- The demo user never reaches real users' data. A shortcut that weakens the
  permission code is a failure.
- No new Prisma model and no migration (see Design: the demo user is a normal
  user).
- No realtime test in CI. The socket server is a separate repo. The realtime
  check stays manual.
- No rate limiting, no captcha. Daily reset limits the damage.

## Approaches

The demo account needs to be safe next to real data. We looked at two ways.

- **A. Demo user in the production database, with a daily reset (chosen by the
  owner).** One Credentials provider, one seed function, one cron route.
  Small, and it uses the permission code that already exists. Trade-off:
  between two resets, anyone can edit the demo data.
- **B. Separate demo deployment with its own database.** No risk to real data.
  Trade-off: a second Vercel project, a second database and two links. More to
  keep running.
- Read-only demo user: rejected. A recruiter could not create an issue or drag
  a card.

## Design

The work has three parts, in this order: 4a login and seed, 4b E2E and CI,
4c README. 4b tests what 4a builds. 4c shows what 4a and 4b prove.

### 4a. Demo login, seed and reset

**Login.** `authOptions.ts` gets a second provider, `CredentialsProvider` with
id `demo`. It has no fields. Its `authorize` returns the demo user, found by
email `demo@issue-tracker.dev`, and returns `null` if the user does not exist.
The provider is in the list only when `DEMO_ENABLED=true` (server env).
The session is already a JWT, so a Credentials provider works with the
existing adapter. The session callback and the socket token do not change.

The home page shows a "Try the demo" button under the Google button. The server
page passes `demoEnabled` to `HomePage`. The button calls
`signIn("demo", { callbackUrl })` and goes to the demo group.

**Seed.** One function, `seedDemo(prisma)` in `lib/demoSeed.ts`, does all of
this inside one transaction:

1. Delete the old demo data: every group the demo user owns, and the demo
   users. The schema does not cascade every relation (for example
   `Issue.groupId`, `Issue.authorId` and `Group.creatorId` have no
   `onDelete: Cascade`), and no migration is allowed. So the function deletes
   rows in an order that respects the foreign keys: notifications, changes,
   comments, issues, group members and invitations, groups, then users. The
   builder checks the schema for the exact list.
2. Create three users: the demo user (name "Demo") and two fake teammates. All
   have emails ending in `@demo.invalid`, except the demo user. Nobody can sign
   in as the teammates, because only the `demo` provider exists and it returns
   the demo user only.
3. Create the group "Demo board". The demo user is OWNER. The teammates are
   members.
4. Create about 40 issues across the three statuses and the three priorities,
   with assignees, so the board and the tiles look full. Titles read like real
   work. Some issues have comments and some have a history of status changes.
   A few notifications exist for the demo user.
5. Make the content cover the features a recruiter will try: a search word
   that matches several issues, every column with at least a few cards (no
   column over the 30 card limit), and one issue with a long markdown
   description.

`npm run db:seed` runs the same function against the local database. It uses
the same guard as `db:login`: it refuses a non-local `DATABASE_URL`. Production
seed runs only through the cron route below. The E2E suite calls the function
directly against the test database.

**Reset.** `app/api/cron/demo-reset/route.ts` handles `GET`. It checks the
header `Authorization: Bearer <CRON_SECRET>` and answers 401 on mismatch. It
answers 404 if `DEMO_ENABLED` is not `true`. Then it calls `seedDemo`.
`vercel.json` runs it once a day. The owner sets `DEMO_ENABLED` and
`CRON_SECRET` in Vercel. The first call to the route (by hand, with the
secret) creates the demo data.

**Limits for the demo user.** The server refuses these when the session user is
the demo user, with a clear message:

- Sending an invitation (`POST /api/groups/[groupId]/invitations`): 403 "Invites
  are turned off in the demo." This is what stops mail to strangers.
- Creating a group (`POST /api/groups`): 403 with the same style of message.
  This keeps the demo to one group, so the reset is complete.

The UI shows the same message through the existing `apiErrorMessage` toast. No
other limit. Editing, assigning, commenting and dragging all work.

How the server knows the user is the demo user: it compares the session email
with the constant `DEMO_EMAIL` in `lib/demo.ts`. One helper, `isDemoUser`.

### 4b. E2E and CI

**E2E.** Playwright, Chromium only, in `e2e/`. It runs against `next build` plus
`next start` with the test database. `globalSetup` runs migrations and
`seedDemo`. Tests:

1. Anonymous visit to `/dashboard/groups` goes to the sign-in page.
2. "Try the demo" signs in and shows the "Demo board" group.
3. Search by a word from a seeded title shows only matching issues. Clear
   brings all issues back.
4. Create an issue. It shows in the list.
5. Board: move a card to another column with the keyboard. The status stays
   after a reload.
6. Dark mode: choose Dark. The `dark` class stays after a reload.
7. The demo user gets the "Invites are turned off" message when inviting.

Each test is independent: it can run alone. The suite reseeds before it starts.
It does not reseed between tests, so tests must not depend on each other's
data. A test that changes data uses its own issue.

**CI.** One workflow, `.github/workflows/ci.yml`, on push to `main` and on
every pull request. One job, with a Postgres 16 service container (the same
image and port style as `docker-compose.yml`):

1. checkout, Node 20 (the README says 20.9 or newer; the workflow uses 22),
   `npm ci`, with the npm cache;
2. `npm run lint`, `npm run typecheck`;
3. `npm test` (needs the Postgres service);
4. `npm run build`;
5. install the Chromium browser for Playwright, run `npm run e2e`;
6. on failure, upload the Playwright report as an artifact.

The CI env uses dummy values for secrets (`NEXTAUTH_SECRET` and so on). No real
secret goes into the workflow. A status badge goes at the top of the README.

### 4c. README

The README is rewritten, short and honest. Order:

1. Title, one sentence, the CI badge.
2. **Live demo** link and the line "Click *Try the demo*. No account needed.
   The data resets every day."
3. Screenshots: list, board, dark mode, issue with history. They live in
   `docs/screenshots/` and come from the seeded local app. A small script
   makes them again (`npm run screenshots`, Playwright), so they never go
   stale.
4. Features, as a short list.
5. **How it works**, one short section each: permissions (roles and
   `lib/access.ts`), realtime (the separate socket server and the signed
   token), and why these choices (NextAuth, Prisma, Radix, `@hello-pangea/dnd`).
   This is the text the owner uses in an interview.
6. Run it on your machine (the existing section, with `db:seed` added).
7. Tests: how to run unit tests and E2E.
8. Link to the socket server repo.

## Constraints

- No schema change, no migration.
- Pushing `main` deploys to Vercel at once. 4a has two production steps that
  only the owner can do: set `DEMO_ENABLED=true` and `CRON_SECRET` in Vercel,
  then call the reset route once. Code that ships first must be harmless while
  `DEMO_ENABLED` is not set: no button, no provider, the route answers 404.
- The existing 229 unit tests must stay green.
- Tailwind 3.3 and Radix Themes 3.3 rules from earlier parts still apply.
- Commit messages: lowercase conventional prefix.

## Left to the builder

- Exact seed titles, names and texts, as long as they read like real work.
- The Playwright config details (timeouts, retries, port).
- File and helper names that this document does not name.
- How `signIn("demo")` returns to the demo group (any clean way).
- The screenshot script details.
