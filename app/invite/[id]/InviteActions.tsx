"use client";
import { Button } from "@radix-ui/themes";
import axios, { isAxiosError } from "axios";
import { useRouter } from "next/navigation";
import { signIn, signOut } from "next-auth/react";
import { useState } from "react";
import toast from "react-hot-toast";
import { unsubscribeBrowserPush } from "@/app/_notifications/pushClient";
import { apiErrorMessage } from "@/app/helper/apiErrorMessage";

export const SignInButton = ({
  invitationId,
  label,
}: {
  invitationId: string;
  label: string;
}) => {
  const [isRunning, setIsRunning] = useState(false);

  const signInAgain = async () => {
    setIsRunning(true);
    // Drop this browser's push subscription before switching accounts so the
    // previous user's notifications never appear under the new account.
    await unsubscribeBrowserPush({ notifyServer: true });
    // While someone is signed in, NextAuth links the next Google account to
    // them instead of switching. So end the current session first.
    await signOut({ redirect: false });
    await signIn(
      "google",
      { callbackUrl: `/invite/${invitationId}` },
      // Let people pick the account that received the invite.
      { prompt: "select_account" }
    );
  };

  return (
    <Button disabled={isRunning} onClick={signInAgain}>
      {label}
    </Button>
  );
};

export const AnswerButtons = ({ invitationId }: { invitationId: string }) => {
  const router = useRouter();
  const [isRunning, setIsRunning] = useState(false);

  const answer = async (choice: "accept" | "decline") => {
    setIsRunning(true);
    try {
      const { data } = await axios.post(
        `/api/invitations/${invitationId}/${choice}`
      );
      if (choice === "accept") {
        router.push(`/dashboard/groups/${data.groupId}/issues`);
      } else {
        toast.success("Invite declined");
        router.push("/dashboard/groups");
      }
      router.refresh();
    } catch (error) {
      setIsRunning(false);
      toast.error(apiErrorMessage(error));
      // Canceled or expired in the meantime: show the current state.
      if (isAxiosError(error) && error.response?.status === 410) {
        router.refresh();
      }
    }
  };

  return (
    <>
      <Button disabled={isRunning} onClick={() => answer("accept")}>
        Accept
      </Button>
      <Button
        variant="soft"
        color="gray"
        disabled={isRunning}
        onClick={() => answer("decline")}
      >
        Decline
      </Button>
    </>
  );
};
