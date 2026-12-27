import { NextResponse } from "next/server";
import { bulkIssueSchema } from "@/app/validationSchema";
import { apiRoute, requireMembership } from "@/lib/access";
import { scheduleStorageDelete } from "@/lib/attachments";
import { bulkUpdateIssues } from "@/lib/bulkIssues";
import { sendBulkPush } from "@/lib/push";
import { signal } from "@/lib/realtime";

type Context = { params: Promise<{ groupId: string }> };

export const POST = apiRoute<Context>(async (req, { params }) => {
  const { group, actor } = await requireMembership((await params).groupId);
  const { issueIds, action } = bulkIssueSchema.parse(await req.json());
  const result = await bulkUpdateIssues({
    groupId: group.id,
    actor,
    issueIds,
    action,
  });

  if (result.count > 0) {
    scheduleStorageDelete(result.queuedDeletes);
    signal({ groupId: group.id, notify: result.recipients });
    sendBulkPush(result.pushJobs);
  }

  return NextResponse.json({ count: result.count });
});
