import { Pencil2Icon } from "@radix-ui/react-icons";
import { Button } from "@radix-ui/themes";
import Link from "next/link";

const EditIssueButton = ({ issueId }: { issueId: number }) => (
  <Button asChild variant="outline" color="gray" highContrast>
    <Link href={`/issues/${issueId}/edit`}>
      <Pencil2Icon aria-hidden />
      Edit issue
    </Link>
  </Button>
);

export default EditIssueButton;
