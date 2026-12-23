"use client";
import { Button } from "@radix-ui/themes";
import axios from "axios";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { ConfirmDialog } from "@/app/_components";

type Props = { issueId: number; groupId: number };

const DeleteIssueButton = ({ issueId, groupId }: Props) => {
  const router = useRouter();

  return (
    <ConfirmDialog
      trigger={
        <Button variant="outline" color="red">
          Delete issue
        </Button>
      }
      title="Delete this issue?"
      description="This can't be undone."
      confirmLabel="Delete issue"
      onConfirm={async () => {
        await axios.delete(`/api/issue/${issueId}`);
        toast.success("Issue deleted");
        router.push(`/dashboard/groups/${groupId}/issues`);
        router.refresh();
      }}
    />
  );
};

export default DeleteIssueButton;
