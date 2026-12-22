import { Flex, Heading } from "@radix-ui/themes";
import type { Metadata } from "next";
import { guardPage, requireMembership } from "@/lib/access";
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
  const invites = canManage ? await listPendingInvitations(group.id) : [];

  return (
    <Flex direction="column" gap="6">
      <section>
        <Heading as="h2" size="3" mb="2">
          Members ({members.length})
        </Heading>
        <MemberList
          groupId={group.id}
          members={members}
          canManage={canManage}
        />
      </section>

      {canManage && (
        <section>
          <Heading as="h2" size="3" mb="2">
            Invite someone
          </Heading>
          <InviteForm groupId={group.id} />
        </section>
      )}

      {invites.length > 0 && (
        <section>
          <Heading as="h2" size="3" mb="2">
            Pending invites
          </Heading>
          <PendingInvites groupId={group.id} invites={invites} />
        </section>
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
