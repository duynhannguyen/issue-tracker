"use client";

import { Button, Text } from "@radix-ui/themes";
import axios from "axios";
import { FileText, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { ConfirmDialog } from "@/app/_components";
import { apiErrorMessage } from "@/app/helper/apiErrorMessage";
import {
  type AttachmentDto,
  attachmentUrl,
  formatFileSize,
  isImageMimeType,
} from "@/lib/attachmentsConstants";

type Props = {
  attachments: AttachmentDto[];
  onDeleted?: () => Promise<void> | void;
};

const DeleteAttachmentButton = ({
  item,
  variant,
  iconSize,
  onRemove,
}: {
  item: AttachmentDto;
  variant: "solid" | "ghost";
  iconSize: number;
  onRemove: (id: string) => Promise<void>;
}) => (
  <ConfirmDialog
    trigger={
      <Button
        size="1"
        variant={variant}
        color="red"
        aria-label={`Delete ${item.filename}`}
      >
        <Trash2 size={iconSize} />
      </Button>
    }
    title="Delete this file?"
    description={`"${item.filename}" will be permanently removed.`}
    confirmLabel="Delete"
    onConfirm={async () => {
      try {
        await onRemove(item.id);
      } catch (error) {
        toast.error(apiErrorMessage(error));
      }
    }}
  />
);

const AttachmentList = ({ attachments, onDeleted }: Props) => {
  if (attachments.length === 0) return null;

  const images = attachments.filter((item) => isImageMimeType(item.mimeType));
  const files = attachments.filter((item) => !isImageMimeType(item.mimeType));

  const remove = async (id: string) => {
    await axios.delete(`/api/attachments/${id}`);
    toast.success("File deleted");
    await onDeleted?.();
  };

  return (
    <div className="space-y-2 pt-1">
      {images.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {images.map((item) => {
            const href = attachmentUrl(item.id);
            return (
              <div
                key={item.id}
                className="group relative overflow-hidden rounded-md border border-[--gray-6] bg-[--gray-2]"
              >
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={`${item.filename} (${formatFileSize(item.size)})`}
                  className="block"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={href}
                    alt={item.filename}
                    loading="lazy"
                    className="max-h-48 max-w-[16rem] object-cover"
                  />
                </a>
                {item.canDelete && onDeleted && (
                  <div className="absolute right-1 top-1">
                    <DeleteAttachmentButton
                      item={item}
                      variant="solid"
                      iconSize={12}
                      onRemove={remove}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {files.length > 0 && (
        <ul className="space-y-1.5">
          {files.map((item) => {
            const href = attachmentUrl(item.id);
            return (
              <li
                key={item.id}
                className="flex items-center gap-2 rounded-md border border-[--gray-6] bg-[--gray-2] px-2.5 py-1.5"
              >
                <FileText size={15} className="shrink-0 text-[--gray-11]" />
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-w-0 flex-1 truncate text-sm hover:underline"
                >
                  {item.filename}
                </a>
                <Text size="1" color="gray" className="shrink-0">
                  {formatFileSize(item.size)}
                </Text>
                {item.canDelete && onDeleted && (
                  <DeleteAttachmentButton
                    item={item}
                    variant="ghost"
                    iconSize={13}
                    onRemove={remove}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default AttachmentList;
