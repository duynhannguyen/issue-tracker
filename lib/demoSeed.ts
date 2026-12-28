// Builds the demo data. The same function runs for the local database
// (`npm run db:seed`), the E2E tests and the daily reset on production.
// It imports no `@/` alias, so `tsx` can run it from a script.
import type { PrismaClient } from "@prisma/client";
import { ATTACHMENT_PENDING_DELETE_GRACE_MS } from "./attachmentsConstants";
import {
  DEMO_EMAIL,
  DEMO_GROUP_NAME,
  FAKE_EMAIL_DOMAIN,
} from "./demo";
import { addDaysIso, parseIsoDate, todayIsoUtc } from "./dueDate";
import type { LabelColor } from "./issueLabelsConstants";
import { formatMention } from "./mentions";

const DAY_MS = 24 * 60 * 60 * 1000;
const STATUSES = ["OPEN", "IN_PROGRESS", "CLOSED"] as const;
const PRIORITIES = ["HIGH", "MEDIUM", "LOW"] as const;

const DEMO_LABELS: readonly { name: string; color: LabelColor }[] = [
  { name: "Bug", color: "red" },
  { name: "Feature", color: "blue" },
  { name: "UX", color: "purple" },
  { name: "Performance", color: "orange" },
  { name: "Security", color: "pink" },
  { name: "Docs", color: "green" },
];

const DEMO_ISSUE_LABELS: readonly (readonly string[])[] = [
  ["Bug", "UX"],
  ["Feature", "UX"],
  ["Feature"],
  ["Bug", "Docs"],
  ["Bug", "Security"],
  ["Performance"],
  ["Feature", "UX"],
  ["Security"],
  ["Bug"],
  ["Feature", "UX"],
  ["UX"],
  ["Feature", "Security"],
  ["UX"],
  ["Bug", "UX"],
  ["Docs"],
  ["UX"],
  ["Security"],
  ["Bug", "UX"],
  ["Docs", "Security"],
  ["Bug", "UX"],
  ["UX", "Security"],
  ["Performance", "Feature"],
  ["Performance"],
  ["Bug"],
  ["UX"],
  ["UX", "Security"],
  ["Docs", "UX"],
  ["Performance", "Bug"],
  ["Feature"],
  ["Performance"],
  ["Feature", "UX"],
  ["Performance"],
  ["Security"],
  ["Feature", "UX"],
  ["Bug"],
  ["Docs", "UX"],
];

const DEMO_DUE_OFFSETS: readonly (number | null)[] = [
  -2, 2, -7, 1, -1, -10, 0, 5, null, 7, null, -4,
  3, -3, -12, null, 1, -5, 10, 4, null, 14, 2, -6,
  -5, 6, null, -1, null, -9, 8, 12, -3, null, 0, null,
];

const TITLES = [
  "Login button does nothing on Safari",
  "Add dark mode to the settings page",
  "Export issues to CSV",
  "Fix typo on the pricing page",
  "Users stay on the login page after a wrong password",
  "Search is slow with more than 1,000 issues",
  "Add keyboard shortcuts for the board",
  "Upgrade to the latest Node LTS",
  "Email notifications arrive twice",
  "Sort the member list by role",
  "Add a favicon for the dark theme",
  "Remember me option on the login form",
  "Show the assignee avatar on cards",
  "Comment box loses text on refresh",
  "Write the contributor guide",
  "Improve the empty state of the issue list",
  "Add a rate limit to the invite endpoint",
  "Mobile menu overlaps the page title",
  "Document the permission rules",
  "Priority badge has low contrast in light mode",
  "Show a clear error when login fails",
  "Add pagination to the notification list",
  "Cache the group list on the server",
  "Fix 500 error on empty search",
  "Make the table header sticky",
  "Add a confirm step before removing a member",
  "Translate error messages to Vietnamese",
  "Drag and drop lags with 30 cards",
  "Add an assigned to me filter",
  "Slow first load on the dashboard",
  "Show relative time on comments",
  "Remove unused dependencies",
  "Add tests for the invite flow",
  "Highlight search matches in titles",
  "Fix wrong count in the status tiles",
  "Add a short tour for new users",
];

const LONG_DESCRIPTION = `## What happens

On Safari 17 the **Sign in** button does not react to a click.

## Steps to reproduce

1. Open the home page in Safari.
2. Click the sign in button.
3. Nothing happens and the console shows an error.

## What we tried

- Clearing the cache: no change.
- Another browser: works in Chrome and Firefox.

\`\`\`ts
// The click handler never runs when this check fails.
if (!window.crypto?.randomUUID) return;
\`\`\`
`;

const COMMENTS = [
  "I can reproduce this on my machine too.",
  "Looks like a small fix. I will take it this week.",
  "Can we add a test for this before we close it?",
  "Moved to in progress. The first draft is ready for review.",
  "Thanks, this works for me now.",
  "I think this also affects the mobile layout.",
  "Added more details to the description.",
  "Not urgent, but it would be nice to have.",
];

export async function seedDemo(
  prisma: PrismaClient,
  now: Date = new Date()
): Promise<{ groupId: number; issueCount: number }> {
  return prisma.$transaction(
    async (tx) => {
      const demo = await tx.user.upsert({
        where: { email: DEMO_EMAIL },
        create: { name: "Demo", email: DEMO_EMAIL },
        update: { name: "Demo" },
      });

      // Lock the demo groups and their issues first so concurrent uploads or
      // edits wait and cannot slip past attachment cleanup or break FKs.
      await tx.$queryRaw`SELECT "id" FROM "Group" WHERE "creatorId" = ${demo.id} FOR UPDATE`;
      await tx.$queryRaw`
        SELECT "id" FROM "Issue"
        WHERE "groupId" IN (SELECT "id" FROM "Group" WHERE "creatorId" = ${demo.id})
        FOR UPDATE
      `;

      // Queue any R2 objects attached to demo issues/comments (including files
      // uploaded by real members of the demo group) before cascading deletes.
      const attachmentsToClean = await tx.attachment.findMany({
        where: {
          OR: [
            { issue: { belongToGroup: { creatorId: demo.id } } },
            { uploaderId: demo.id },
            { uploader: { email: { endsWith: FAKE_EMAIL_DOMAIN } } },
            { comment: { authorId: demo.id } },
            { comment: { parent: { authorId: demo.id } } },
          ],
        },
        select: { storageKey: true, status: true },
      });
      if (attachmentsToClean.length > 0) {
        const pendingDeleteAfter = new Date(
          now.getTime() + ATTACHMENT_PENDING_DELETE_GRACE_MS
        );
        await tx.pendingStorageDelete.createMany({
          data: attachmentsToClean.map((row) => ({
            storageKey: row.storageKey,
            deleteAfter:
              row.status === "PENDING" ? pendingDeleteAfter : now,
          })),
          skipDuplicates: true,
        });
      }

      // The demo user row stays, so open sessions stay valid. Everything that
      // ties it to a login or to a real group goes, so no one keeps access
      // between two resets.
      await tx.account.deleteMany({ where: { userId: demo.id } });
      await tx.session.deleteMany({ where: { userId: demo.id } });
      await tx.pushSubscription.deleteMany({ where: { userId: demo.id } });
      await tx.invitation.deleteMany({ where: { email: DEMO_EMAIL } });
      await tx.groupMember.deleteMany({ where: { userId: demo.id } });
      await tx.notification.deleteMany({ where: { recipientId: demo.id } });
      await tx.commentMention.deleteMany({ where: { userId: demo.id } });
      await tx.commentReaction.deleteMany({ where: { userId: demo.id } });
      await tx.comment.deleteMany({ where: { authorId: demo.id } });
      await tx.issueChange.deleteMany({ where: { actorId: demo.id } });
      await tx.issue.updateMany({
        where: { assignedToUserId: demo.id },
        data: { assignedToUserId: null },
      });

      // The schema does not cascade every relation, so delete in this order.
      await tx.issue.deleteMany({
        where: { belongToGroup: { creatorId: demo.id } },
      });
      await tx.group.deleteMany({ where: { creatorId: demo.id } });
      await tx.user.deleteMany({
        where: { email: { endsWith: FAKE_EMAIL_DOMAIN } },
      });

      const mai = await tx.user.create({
        data: { name: "Mai Tran", email: `mai${FAKE_EMAIL_DOMAIN}` },
      });
      const long = await tx.user.create({
        data: { name: "Long Pham", email: `long${FAKE_EMAIL_DOMAIN}` },
      });
      const people = [demo, mai, long];

      const group = await tx.group.create({
        data: {
          name: DEMO_GROUP_NAME,
          creatorId: demo.id,
          members: {
            create: [
              { userId: demo.id, role: "OWNER" },
              { userId: mai.id },
              { userId: long.id },
            ],
          },
        },
      });

      const daysAgo = (days: number) =>
        new Date(now.getTime() - days * DAY_MS);
      const todayIso = todayIsoUtc(now);

      await tx.issue.createMany({
        data: TITLES.map((title, i) => {
          const dueOffset = DEMO_DUE_OFFSETS[i];
          return {
            title,
            description:
              i === 0
                ? LONG_DESCRIPTION
                : `Reported by the team. See the comments for details (${i + 1}).`,
            groupId: group.id,
            status: STATUSES[i % 3],
            priority: PRIORITIES[Math.floor(i / 3) % 3],
            authorId: people[(i + 1) % 3].id,
            assignedToUserId:
              i % 5 === 4 ? null : people[Math.floor(i / 2) % 3].id,
            dueDate:
              dueOffset === null || dueOffset === undefined
                ? null
                : parseIsoDate(addDaysIso(todayIso, dueOffset)),
            createdAt: daysAgo(14 - (i * 13) / TITLES.length),
          };
        }),
      });
      const issues = await tx.issue.findMany({
        where: { groupId: group.id },
        orderBy: { id: "asc" },
      });

      await tx.label.createMany({
        data: DEMO_LABELS.map((label) => ({
          groupId: group.id,
          name: label.name,
          color: label.color,
        })),
      });
      const createdLabels = await tx.label.findMany({
        where: { groupId: group.id },
        select: { id: true, name: true },
      });
      const labelIdByName = new Map(
        createdLabels.map((label) => [label.name, label.id])
      );
      const issueLabelRows = issues.flatMap((issue, i) =>
        (DEMO_ISSUE_LABELS[i] ?? []).flatMap((name) => {
          const labelId = labelIdByName.get(name);
          return labelId === undefined ? [] : [{ issueId: issue.id, labelId }];
        })
      );
      if (issueLabelRows.length > 0) {
        await tx.issueLabel.createMany({ data: issueLabelRows });
      }

      // Comments on every 4th issue, written by the two teammates.
      const commented = issues.filter((_, i) => i % 4 === 0);
      await tx.comment.createMany({
        data: commented.map((issue, k) => ({
          issueId: issue.id,
          authorId: people[1 + (k % 2)].id,
          body:
            k === 0
              ? `${formatMention("Demo", demo.id)} ${COMMENTS[0]}`
              : COMMENTS[k % COMMENTS.length],
          createdAt: new Date(issue.createdAt.getTime() + DAY_MS / 2),
        })),
      });

      // History on issues 1, 5, 9, ...: a status change or a new assignee.
      const changed = issues.filter((_, i) => i % 4 === 1);
      await tx.issueChange.createMany({
        data: changed.map((issue, k) => {
          const actorId = people[1 + (k % 2)].id;
          const createdAt = new Date(issue.createdAt.getTime() + DAY_MS);
          return k % 2 === 0
            ? {
                issueId: issue.id,
                actorId,
                field: "STATUS" as const,
                oldValue: "OPEN",
                newValue: issue.status === "OPEN" ? "IN_PROGRESS" : issue.status,
                createdAt,
              }
            : {
                issueId: issue.id,
                actorId,
                field: "ASSIGNEE" as const,
                oldValue: null,
                newValue: issue.assignedToUserId,
                createdAt,
              };
        }),
      });

      // Three unread notifications for the demo user: two comments, one change.
      const inGroup = { issue: { groupId: group.id } };
      const comments = await tx.comment.findMany({
        where: inGroup,
        orderBy: { id: "asc" },
        take: 2,
      });
      const firstChange = await tx.issueChange.findFirstOrThrow({
        where: inGroup,
        orderBy: { id: "asc" },
      });
      if (comments[0]) {
        await tx.commentMention.create({
          data: { commentId: comments[0].id, userId: demo.id },
        });
        await tx.comment.createMany({
          data: [
            {
              issueId: comments[0].issueId,
              authorId: demo.id,
              parentId: comments[0].id,
              body: "Good catch, I can reproduce this on Safari 17.4 too.",
              createdAt: new Date(comments[0].createdAt.getTime() + 60 * 60 * 1000),
            },
            {
              issueId: comments[0].issueId,
              authorId: mai.id,
              parentId: comments[0].id,
              body: "Confirmed — looks like the click handler returns early there.",
              createdAt: new Date(
                comments[0].createdAt.getTime() + 2 * 60 * 60 * 1000
              ),
            },
          ],
        });
      }
      await tx.notification.createMany({
        data: [
          ...comments.map((c, i) => ({
            recipientId: demo.id,
            issueId: c.issueId,
            commentId: c.id,
            ...(i === 0 && { reason: "MENTION" as const }),
            createdAt: now,
          })),
          {
            recipientId: demo.id,
            issueId: firstChange.issueId,
            changeId: firstChange.id,
            createdAt: now,
          },
        ],
      });

      const sampleReactions: {
        commentId: number;
        userId: string;
        emoji: string;
        createdAt: Date;
      }[] = [];
      if (comments[0]) {
        sampleReactions.push(
          {
            commentId: comments[0].id,
            userId: demo.id,
            emoji: "👍",
            createdAt: now,
          },
          {
            commentId: comments[0].id,
            userId: mai.id,
            emoji: "👍",
            createdAt: new Date(now.getTime() + 1000),
          },
          {
            commentId: comments[0].id,
            userId: long.id,
            emoji: "👀",
            createdAt: new Date(now.getTime() + 2000),
          }
        );
      }
      if (comments[1]) {
        sampleReactions.push({
          commentId: comments[1].id,
          userId: demo.id,
          emoji: "🎉",
          createdAt: now,
        });
      }
      if (sampleReactions.length > 0) {
        await tx.commentReaction.createMany({ data: sampleReactions });
      }

      // Realistic activity history for the Demo user so the demo account starts
      // with a lively badge showcase (Silver/Amber frame) across categories.
      const closedIssues = issues.filter((issue) => issue.status === "CLOSED");
      const inProgressIssues = issues.filter(
        (issue) => issue.status === "IN_PROGRESS"
      );
      const demoDay = (daysBack: number, hourUtc: number) => {
        const base = new Date(
          Date.UTC(
            now.getUTCFullYear(),
            now.getUTCMonth(),
            now.getUTCDate() - daysBack,
            hourUtc,
            0,
            0
          )
        );
        return base.getTime() > now.getTime()
          ? new Date(now.getTime() - 30 * 60 * 1000)
          : base;
      };

      const demoChanges: {
        issueId: number;
        actorId: string;
        field:
          | "STATUS"
          | "ASSIGNEE"
          | "DUE_DATE"
          | "PRIORITY"
          | "TITLE"
          | "DESCRIPTION";
        oldValue: string | null;
        newValue: string | null;
        createdAt: Date;
      }[] = [];

      // Close all 12 CLOSED issues as Demo (3 on the same day for Hat Trick,
      // several within 1 hour / 24 hours for Quick Draw & Same-Day Fix, and
      // covering a continuous 7+ day streak).
      closedIssues.forEach((issue, k) => {
        let closedAt: Date;
        if (k === 0) {
          closedAt = new Date(issue.createdAt.getTime() + 30 * 60 * 1000);
        } else if (k < 5) {
          closedAt = new Date(issue.createdAt.getTime() + 6 * 60 * 60 * 1000);
        } else if (k >= 5 && k <= 7) {
          // 3 issues closed on the same Vietnam calendar day (09:00-13:00 VN = 02:00-06:00 UTC).
          closedAt = demoDay(1, 2 + (k - 5) * 2);
        } else {
          closedAt = demoDay(k - 6, 4);
        }
        if (closedAt.getTime() > now.getTime()) {
          closedAt = new Date(now.getTime() - (k + 1) * 15 * 60 * 1000);
        }
        demoChanges.push({
          issueId: issue.id,
          actorId: demo.id,
          field: "STATUS",
          oldValue: "IN_PROGRESS",
          newValue: "CLOSED",
          createdAt: closedAt,
        });
      });

      // Move 10 IN_PROGRESS issues into progress (Momentum badge).
      inProgressIssues.slice(0, 10).forEach((issue, k) => {
        demoChanges.push({
          issueId: issue.id,
          actorId: demo.id,
          field: "STATUS",
          oldValue: "OPEN",
          newValue: "IN_PROGRESS",
          createdAt: demoDay(k % 7, 5),
        });
      });

      // Planning & coordination history (10 each for Coordinator, Deadline
      // Keeper, Priority Setter, Title Polisher, and Wordsmith).
      issues.slice(0, 10).forEach((issue, k) => {
        const at = demoDay(k % 8, 6);
        demoChanges.push(
          {
            issueId: issue.id,
            actorId: demo.id,
            field: "ASSIGNEE",
            oldValue: null,
            newValue: issue.assignedToUserId ?? mai.id,
            createdAt: at,
          },
          {
            issueId: issue.id,
            actorId: demo.id,
            field: "DUE_DATE",
            oldValue: null,
            newValue: addDaysIso(todayIso, k + 1),
            createdAt: at,
          },
          {
            issueId: issue.id,
            actorId: demo.id,
            field: "PRIORITY",
            oldValue: "MEDIUM",
            newValue: issue.priority,
            createdAt: at,
          },
          {
            issueId: issue.id,
            actorId: demo.id,
            field: "TITLE",
            oldValue: `${issue.title} (draft)`,
            newValue: issue.title,
            createdAt: at,
          },
          {
            issueId: issue.id,
            actorId: demo.id,
            field: "DESCRIPTION",
            oldValue: null,
            newValue: null,
            createdAt: at,
          }
        );
      });

      await tx.issueChange.createMany({ data: demoChanges });

      // Extra comments by Demo across issues (Contributor + streak coverage).
      const demoCommentLines = [
        "Reproduced this locally — digging into the root cause now.",
        "I pushed a quick fix and double-checked the edge cases.",
        "Looks crisp on both light and dark mode!",
        "Let's keep this scoped tightly for the next release.",
        "Verified the behavior after the latest update.",
        "Good call, added a follow-up note in the description.",
        "Closing this out once the regression check passes.",
        "Confirmed on Chrome, Firefox, and Safari.",
        "Ready for a second pair of eyes whenever you're free.",
        "Thanks for flagging this early!",
      ];
      await tx.comment.createMany({
        data: demoCommentLines.map((body, k) => ({
          issueId: issues[(k * 3) % issues.length].id,
          authorId: demo.id,
          body,
          createdAt: demoDay(k % 8, 7),
        })),
      });

      // Give Mai a few closed HIGH/LOW events so teammates show Bronze frames.
      await tx.issueChange.createMany({
        data: issues.slice(12, 16).map((issue, k) => ({
          issueId: issue.id,
          actorId: mai.id,
          field: "STATUS" as const,
          oldValue: "OPEN",
          newValue: "CLOSED",
          createdAt: demoDay(k + 1, 8),
        })),
      });

      return { groupId: group.id, issueCount: issues.length };
    },
    { timeout: 30_000, maxWait: 10_000 }
  );
}
