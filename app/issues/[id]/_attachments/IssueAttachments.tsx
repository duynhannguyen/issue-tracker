"use client";

import { Button, Flex, Text, TextField } from "@radix-ui/themes";
import { Paperclip } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ClipboardEvent, useRef, useState } from "react";
import toast from "react-hot-toast";
import { Spinner } from "@/app/_components";
import {
  ATTACHMENT_ACCEPT_ATTR,
  type AttachmentDto,
  MAX_ATTACHMENTS_PER_ISSUE,
} from "@/lib/attachmentsConstants";
import AttachmentList from "./AttachmentList";
import { uploadAttachment, uploadErrorMessage } from "./uploadAttachment";

type Props = {
  issueId: number;
  attachments: AttachmentDto[];
  canUpload: boolean;
};

const IssueAttachments = ({ issueId, attachments, canUpload }: Props) => {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const isFull = attachments.length >= MAX_ATTACHMENTS_PER_ISSUE;

  const handleFiles = async (files: File[]) => {
    if (uploading || files.length === 0) return;
    const remaining = MAX_ATTACHMENTS_PER_ISSUE - attachments.length;
    if (remaining <= 0) {
      toast.error(`An issue can have at most ${MAX_ATTACHMENTS_PER_ISSUE} files`);
      return;
    }
    const picked = files.slice(0, remaining);
    if (files.length > remaining) {
      toast.error(
        `An issue can have at most ${MAX_ATTACHMENTS_PER_ISSUE} files. Not attached: ${files.length - remaining}`
      );
    }
    let uploadedCount = 0;
    setUploading(true);
    try {
      for (const file of picked) {
        await uploadAttachment({ issueId, file, scope: "issue" });
        uploadedCount += 1;
      }
      toast.success(
        uploadedCount === 1
          ? "File attached"
          : `${uploadedCount} files attached`
      );
    } catch (error) {
      toast.error(uploadErrorMessage(error));
    } finally {
      if (uploadedCount > 0) router.refresh();
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    if (uploading) return;
    const files = Array.from(event.clipboardData.files);
    if (files.length === 0) {
      toast.error("There is no image or file to paste");
      return;
    }
    void handleFiles(files);
  };

  if (attachments.length === 0 && !canUpload) return null;

  return (
    <div className="space-y-2 border-t border-[--gray-5] pt-3">
      <Flex align="center" justify="between" gap="2" wrap="wrap">
        <Text size="2" weight="bold">
          Attachments{attachments.length > 0 ? ` (${attachments.length})` : ""}
        </Text>
        {canUpload && (
          <>
            <input
              ref={inputRef}
              type="file"
              multiple
              accept={ATTACHMENT_ACCEPT_ATTR}
              aria-label="Attach files to issue"
              className="hidden"
              onChange={(event) =>
                void handleFiles(Array.from(event.target.files ?? []))
              }
            />
            <Button
              type="button"
              size="1"
              variant="soft"
              color="gray"
              disabled={uploading || isFull}
              onClick={() => inputRef.current?.click()}
            >
              <Paperclip size={13} />
              {uploading ? "Uploading…" : "Attach file"}
              {uploading && <Spinner />}
            </Button>
          </>
        )}
      </Flex>
      <AttachmentList
        attachments={attachments}
        onDeleted={() => router.refresh()}
      />
      {canUpload && !isFull && (
        // Only a place to paste into: the empty `value` drops typed text. Never
        // disabled, so it keeps the focus for the next paste.
        <TextField.Root
          size="2"
          aria-label="Paste an image or file to attach"
          placeholder={
            uploading ? "Uploading…" : "Paste an image or file here (Ctrl+V)"
          }
          autoComplete="off"
          value=""
          onChange={() => {}}
          onPaste={onPaste}
        />
      )}
    </div>
  );
};

export default IssueAttachments;
