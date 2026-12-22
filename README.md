# Issue Tracker

Track issues in groups. People join a group by invitation, and what they can do
there depends on their role.

Built with Next.js 16, React 19, Radix Themes, NextAuth, Prisma and Postgres.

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

### Try it with several accounts

`npm run db:login ana` prints a session cookie for a local test user. `ben` and
`cat` work too. In the browser's developer tools, add it as a cookie for
`localhost`, and open the app. The script only works with a local database.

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
```

The tests delete all rows in that database. They only run against a local
database whose name ends in `_test`.

## Who can do what

| | Owner | Member |
|---|---|---|
| See the group, its members and issues; create issues | Yes | Yes |
| Edit an issue or change its status | Any issue | Issues they created or are assigned to |
| Assign or delete an issue | Any issue | Issues they created |
| Invite and remove people | Yes | No |
| Leave the group | No | Yes |

People outside a group get "not found" for everything in it.

The rules are in [`lib/permissions.ts`](lib/permissions.ts). Every page and API
route reaches them through [`lib/access.ts`](lib/access.ts).
