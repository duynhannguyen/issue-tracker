"use client";
import { Button } from "@radix-ui/themes";
import toast from "react-hot-toast";

type Props = { url: string; email: string };

const CopyLinkButton = ({ url, email }: Props) => (
  <Button
    type="button"
    variant="soft"
    color="gray"
    aria-label={`Copy invite link for ${email}`}
    onClick={async () => {
      try {
        await navigator.clipboard.writeText(url);
        toast.success("Link copied");
      } catch {
        toast.error("Couldn't copy the link");
      }
    }}
  >
    Copy link
  </Button>
);

export default CopyLinkButton;
