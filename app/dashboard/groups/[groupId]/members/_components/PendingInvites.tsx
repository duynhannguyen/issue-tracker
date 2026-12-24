"use client";
import { Button, Flex, Text } from "@radix-ui/themes";
import axios from "axios";
import { formatDistanceToNowStrict } from "date-fns";
import { useRouter } from "next/navigation";
import { useState } from "react";
import toast from "react-hot-toast";
import { apiErrorMessage } from "@/app/helper/apiErrorMessage";
import type { PendingInviteDto } from "@/lib/invitations";
import CopyLinkButton from "./CopyLinkButton";
import { sendInvite } from "./sendInvite";

type Props = { groupId: number; invites: PendingInviteDto[] };

const PendingInvites = ({ groupId, invites }: Props) => (
  <ul className="divide-y divide-[--gray-6]">
    {invites.map((invite) => (
      <PendingInvite key={invite.id} groupId={groupId} invite={invite} />
    ))}
  </ul>
);

const PendingInvite = ({
  groupId,
  invite,
}: {
  groupId: number;
  invite: PendingInviteDto;
}) => {
  const router = useRouter();
  const [isRunning, setIsRunning] = useState(false);
  const { id, email, url, expired, expiresAt } = invite;

  const run = async (action: () => Promise<void>) => {
    setIsRunning(true);
    try {
      await action();
      router.refresh();
    } catch (error) {
      toast.error(apiErrorMessage(error));
    } finally {
      setIsRunning(false);
    }
  };

  const resend = async () => {
    const { emailSent } = await sendInvite(groupId, email);
    if (emailSent) toast.success(`Invite sent to ${email}`);
    else toast.error("The email could not be sent. Copy the link instead.");
  };

  const cancel = async () => {
    await axios.delete(`/api/invitations/${id}`);
    toast.success("Invite canceled");
  };

  return (
    <Flex align="center" gap="3" px="4" py="3" wrap="wrap" asChild>
      <li>
        <div className="min-w-0 flex-1 basis-48">
          <Text as="div" size="2" truncate>
            {email}
          </Text>
          <Text as="div" size="1" color={expired ? "red" : "gray"}>
            {expired
              ? "Expired"
              : `Expires in ${formatDistanceToNowStrict(expiresAt, {
                  unit: "day",
                  roundingMethod: "ceil",
                })}`}
          </Text>
        </div>
        <Flex gap="2" wrap="wrap">
          {!expired && <CopyLinkButton url={url} email={email} />}
          <Button
            variant="soft"
            disabled={isRunning}
            aria-label={`Resend invite to ${email}`}
            onClick={() => run(resend)}
          >
            Resend
          </Button>
          <Button
            variant="soft"
            color="red"
            disabled={isRunning}
            aria-label={`Cancel invite to ${email}`}
            onClick={() => run(cancel)}
          >
            Cancel
          </Button>
        </Flex>
      </li>
    </Flex>
  );
};

export default PendingInvites;
