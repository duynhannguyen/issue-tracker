import { Button, Flex, Heading, Text } from "@radix-ui/themes";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { getCurrentUser } from "@/lib/access";
import { getInvitationView, maskEmail } from "@/lib/invitations";
import prisma from "@/prisma/client";
import { AnswerButtons, SignInButton } from "./InviteActions";

export const metadata: Metadata = {
  title: "Issue Tracker | Invitation",
  // The link is meant for one person.
  robots: { index: false },
};

const InvitePage = async ({ params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const invitation = await prisma.invitation.findUnique({
    where: { id },
    include: {
      group: { select: { id: true, name: true } },
      invitedBy: { select: { name: true } },
    },
  });
  if (!invitation) notFound();

  const { group, invitedBy } = invitation;
  const user = await getCurrentUser();
  const membership =
    user &&
    (await prisma.groupMember.findUnique({
      where: { groupId_userId: { groupId: group.id, userId: user.id } },
    }));
  const view = getInvitationView({
    invitation,
    userEmail: user?.email ?? null,
    isMember: !!membership,
    now: new Date(),
  });
  const invited = `${
    invitedBy.name ?? "Someone"
  } invited you to this group on Issue Tracker.`;

  switch (view) {
    case "SIGNED_OUT":
      return (
        <InviteCard title={`Join ${group.name}`} text={invited}>
          <SignInButton invitationId={id} label="Sign in with Google" />
        </InviteCard>
      );
    case "WRONG_ACCOUNT":
      return (
        <InviteCard
          title="This invite is for another account"
          text={`It was sent to ${maskEmail(
            invitation.email
          )}. You are signed in as ${user?.email}.`}
        >
          <SignInButton invitationId={id} label="Switch account" />
        </InviteCard>
      );
    case "PENDING":
      return (
        <InviteCard title={`Join ${group.name}`} text={invited}>
          <AnswerButtons invitationId={id} />
        </InviteCard>
      );
    case "ACCEPTED":
      return (
        <InviteCard title={`You're already in ${group.name}`}>
          <Button asChild>
            <Link href={`/dashboard/groups/${group.id}/issues`}>
              Open group
            </Link>
          </Button>
        </InviteCard>
      );
    case "UNAVAILABLE":
      return (
        <InviteCard
          title="This invite is no longer available"
          text="Ask the group owner for a new one."
        >
          <Button asChild variant="soft">
            <Link href="/dashboard/groups">Go to your groups</Link>
          </Button>
        </InviteCard>
      );
  }
};

const InviteCard = ({
  title,
  text,
  children,
}: {
  title: string;
  text?: string;
  children: ReactNode;
}) => (
  <div className="panel mx-auto mt-10 max-w-md p-8">
    <Flex direction="column" align="center" gap="3">
      <Heading size="5" align="center" className="break-words max-w-full">
        {title}
      </Heading>
      {text && (
        <Text color="gray" align="center" className="break-words max-w-full">
          {text}
        </Text>
      )}
      <Flex gap="3" mt="2">
        {children}
      </Flex>
    </Flex>
  </div>
);

export default InvitePage;
