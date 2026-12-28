import { Flex } from "@radix-ui/themes";
import type { Metadata } from "next";
import { Panel } from "@/app/_components";
import { guardPage, requireMembership } from "@/lib/access";
import { getBadgeSummariesForUsers } from "@/lib/badges";
import { listMembers } from "@/lib/groups";
import { listPendingInvitations } from "@/lib/invitations";
import { canLeaveGroup, canManageMembers } from "@/lib/permissions";
import InviteForm from "./_components/InviteForm";
import LeaveGroupButton from "./_components/LeaveGroupButton";
import MemberList from "./_components/MemberList";
import PendingInvites from "./_components/PendingInvites";

export const metadata: Metadata = {
  title: "Issue Tracker | Members",
  description: "People in this group",
};

const MembersPage = async ({
  params,
}: {
  params: Promise<{ groupId: string }>;
}) => {
  const { user, group, actor } = await guardPage(
    requireMembership((await params).groupId)
  );
  const canManage = canManageMembers(actor);
  const members = await listMembers(group.id);
  const badgeSummaries = await getBadgeSummariesForUsers(
    members.map((m) => m.id)
  );
  const invites = canManage ? await listPendingInvitations(group.id) : [];

  return (
    <Flex direction="column" gap="4">
      <Panel title={`Members (${members.length})`}>
        <MemberList
          groupId={group.id}
          members={members}
          canManage={canManage}
          badgeSummaries={badgeSummaries}
        />
      </Panel>

      {canManage && (
        <Panel title="Invite someone">
          <InviteForm groupId={group.id} />
        </Panel>
      )}

      {invites.length > 0 && (
        <Panel title="Pending invites">
          <PendingInvites groupId={group.id} invites={invites} />
        </Panel>
      )}

      {canLeaveGroup(actor) && (
        <div>
          <LeaveGroupButton
            groupId={group.id}
            groupName={group.name}
            userId={user.id}
          />
        </div>
      )}
    </Flex>
  );
};

export default MembersPage;
