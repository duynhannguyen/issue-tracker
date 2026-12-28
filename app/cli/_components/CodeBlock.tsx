"use client";
import { Button } from "@radix-ui/themes";
import toast from "react-hot-toast";

type Props = {
  /** Names the copy button, such as "Copy sign-in commands". */
  label: string;
  code: string;
};

const CodeBlock = ({ label, code }: Props) => {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success("Copied");
    } catch {
      toast.error("Could not copy. Select the text and copy it.");
    }
  };

  return (
    <div className="flex items-start gap-2 rounded-md bg-[--gray-3] p-3">
      <pre className="min-w-0 flex-1 whitespace-pre-wrap text-sm leading-6 [overflow-wrap:anywhere]">
        <code>{code}</code>
      </pre>
      <Button
        type="button"
        variant="soft"
        color="gray"
        size="1"
        aria-label={label}
        onClick={copy}
      >
        Copy
      </Button>
    </div>
  );
};

export default CodeBlock;
