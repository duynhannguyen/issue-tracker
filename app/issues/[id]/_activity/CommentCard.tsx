"use client";
import { Avatar, Button, Card, Flex, Text } from "@radix-ui/themes";
import axios from "axios";
import { useRef, useState } from "react";
import toast from "react-hot-toast";
import ReactMarkdown from "react-markdown";
import { ConfirmDialog, TimeAgo } from "@/app/_components";
import type { ActivityItem } from "@/lib/activity";
import CommentForm from "./CommentForm";

type Props = {
  comment: Extract<ActivityItem, { type: "comment" }>;
  /** Reads the timeline again. */
  onChanged: () => Promise<void>;
  onDeleted: () => void;
};

const CommentCard = ({ comment, onChanged, onDeleted }: Props) => {
  const [isEditing, setIsEditing] = useState(false);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const isDeleted = useRef(false);
  const url = `/api/comments/${comment.id}`;
  const { name, image } = comment.author;

  const closeEditor = () => {
    setIsEditing(false);
    editButtonRef.current?.focus();
  };

  return (
    <Card>
      <Flex align="center" gap="2" wrap="wrap" mb="2">
        <span aria-hidden="true">
          <Avatar
            src={image ?? undefined}
            fallback={name[0].toUpperCase()}
            size="1"
            radius="full"
          />
        </span>
        <Text size="2" color="gray" className="min-w-0 flex-1">
          <Text weight="medium" highContrast>
            {name}
          </Text>{" "}
          · <TimeAgo date={comment.createdAt} />
          {comment.edited && " · edited"}
        </Text>
        {comment.canEdit && (
          <Button
            ref={editButtonRef}
            size="1"
            variant="soft"
            color="gray"
            aria-label="Edit comment"
            onClick={() => setIsEditing(true)}
          >
            Edit
          </Button>
        )}
        {comment.canDelete && (
          <ConfirmDialog
            trigger={
              <Button
                size="1"
                variant="soft"
                color="red"
                aria-label="Delete comment"
              >
                Delete
              </Button>
            }
            title="Delete this comment?"
            description="This can't be undone."
            confirmLabel="Delete"
            onConfirm={async () => {
              await axios.delete(url);
              isDeleted.current = true;
              toast.success("Comment deleted");
              await onChanged();
            }}
            onCloseAutoFocus={(event) => {
              if (!isDeleted.current) return;
              event.preventDefault();
              onDeleted();
            }}
          />
        )}
      </Flex>

      {isEditing ? (
        <CommentForm
          initialBody={comment.body}
          submitLabel="Save"
          autoFocus
          onCancel={closeEditor}
          onSubmit={async (body) => {
            await axios.patch(url, { body });
            toast.success("Comment updated");
            await onChanged();
            closeEditor();
          }}
        />
      ) : (
        <div className="prose prose-sm max-w-none">
          <ReactMarkdown>{comment.body}</ReactMarkdown>
        </div>
      )}
    </Card>
  );
};

export default CommentCard;
