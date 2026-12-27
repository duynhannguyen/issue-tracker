"use client";

import { Button, Flex } from "@radix-ui/themes";
import { Paperclip, X } from "lucide-react";
import { useRef } from "react";
import { Spinner } from "@/app/_components";
import {
  ATTACHMENT_ACCEPT_ATTR,
  type AttachmentDto,
  formatFileSize,
  MAX_ATTACHMENTS_PER_COMMENT,
} from "@/lib/attachmentsConstants";

export const CommentAttachmentChips = ({
  attachments,
  isUploading,
  disabled,
  onRemove,
}: {
  attachments: AttachmentDto[];
  isUploading: boolean;
  disabled: boolean;
  onRemove: (id: string) => void;
}) => {
  if (attachments.length === 0 && !isUploading) return null;

  return (
    <Flex gap="2" wrap="wrap" align="center">
      {attachments.map((item) => (
        <span
          key={item.id}
          className="inline-flex max-w-full items-center gap-1.5 rounded border border-[--gray-6] bg-[--gray-2] px-2 py-0.5 text-xs"
        >
          <span className="max-w-[12rem] truncate">{item.filename}</span>
          <span className="text-[--gray-11]">{formatFileSize(item.size)}</span>
          <button
            type="button"
            aria-label={`Remove ${item.filename}`}
            disabled={disabled}
            onClick={() => onRemove(item.id)}
            className="text-[--gray-11] hover:text-[--gray-12]"
          >
            <X size={12} />
          </button>
        </span>
      ))}
      {isUploading && (
        <span className="inline-flex items-center gap-1 text-xs text-[--gray-11]">
          <Spinner /> Uploading…
        </span>
      )}
    </Flex>
  );
};

export const CommentAttachmentButton = ({
  count,
  disabled,
  onPick,
}: {
  count: number;
  disabled: boolean;
  onPick: (files: File[]) => void;
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={ATTACHMENT_ACCEPT_ATTR}
        aria-label="Attach files to comment"
        className="hidden"
        onChange={(event) => {
          const files = event.target.files
            ? Array.from(event.target.files)
            : [];
          onPick(files);
          event.target.value = "";
        }}
      />
      <Button
        type="button"
        size="1"
        variant="soft"
        color="gray"
        disabled={disabled || count >= MAX_ATTACHMENTS_PER_COMMENT}
        onClick={() => fileInputRef.current?.click()}
      >
        <Paperclip size={13} />
        Attach
      </Button>
    </>
  );
};
