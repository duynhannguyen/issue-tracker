"use client";
import { Button } from "@radix-ui/themes";
import axios from "axios";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { ConfirmDialog } from "@/app/_components";

type Props = { groupId: number; groupName: string; userId: string };

const LeaveGroupButton = ({ groupId, groupName, userId }: Props) => {
  const router = useRouter();

  return (
    <ConfirmDialog
      trigger={
        <Button variant="outline" color="red">
          Leave group
        </Button>
      }
      title={`Leave ${groupName}?`}
      description="Issues assigned to you will become unassigned. You need a new invite to come back."
      confirmLabel="Leave group"
      onConfirm={async () => {
        await axios.delete(`/api/groups/${groupId}/members/${userId}`);
        toast.success(`You left ${groupName}`);
        router.push("/dashboard/groups");
        router.refresh();
      }}
    />
  );
};

export default LeaveGroupButton;
