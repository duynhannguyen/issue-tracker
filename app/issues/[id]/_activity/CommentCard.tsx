"use client";
import { Button, Card, Flex, Text } from "@radix-ui/themes";
import axios from "axios";
import { useEffect, useRef } from "react";
import toast from "react-hot-toast";
import { ConfirmDialog, Markdown, TimeAgo, UserAvatar } from "@/app/_components";
import type { ActivityItem } from "@/lib/activity";
import CommentForm from "./CommentForm";
import ReactionBar from "./ReactionBar";

type Props = {
  comment: Extract<ActivityItem, { type: "comment" }>;
  groupId: number;
  isEditing: boolean;
  /** Only the open edit box keeps this card on the page. */
  isOutsideList: boolean;
  onEdit: () => void;
  onStopEditing: () => void;
  /** Reads the timeline again. */
  onChanged: () => Promise<void>;
  /** Toggles a reaction emoji on this comment. */
  onReact: (emoji: string) => Promise<void>;
  /** The card is leaving the page, and had the focus. */
  onRemoved: (neighbour: HTMLElement | null) => void;
};

const CommentCard = ({
  comment,
  groupId,
  isEditing,
  isOutsideList,
  onEdit,
  onStopEditing,
  onChanged,
  onReact,
  onRemoved,
}: Props) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  // Set by a delete, for when the dialog closes.
  const focusAfterDelete = useRef<() => void>(null);
  const url = `/api/comments/${comment.id}`;
  const { name, image } = comment.author;

  // A save calls `closeEditor` from an older render, so it reads a ref.
  const isOutsideListRef = useRef(isOutsideList);
  useEffect(() => {
    isOutsideListRef.current = isOutsideList;
  }, [isOutsideList]);

  // The item after this one, or before it. Ask while the card is on the page.
  const findNeighbour = () => {
    const item = cardRef.current?.closest("li");
    return (item?.nextElementSibling ??
      item?.previousElementSibling ??
      null) as HTMLElement | null;
  };

  const closeEditor = () => {
    // After a save, the person may be typing somewhere else by now.
    if (cardRef.current?.contains(document.activeElement)) {
      if (isOutsideListRef.current) onRemoved(findNeighbour());
      else editButtonRef.current?.focus();
    }
    onStopEditing();
  };

  return (
    <Card
      ref={cardRef}
      className={
        isEditing ? "z-10 isolate overflow-visible [contain:none]" : undefined
      }
    >
      <Flex align="center" gap="2" wrap="wrap" mb="2">
        <UserAvatar name={name} image={image} />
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
            aria-label={`Edit comment by ${name}`}
            onClick={onEdit}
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
                aria-label={`Delete comment by ${name}`}
              >
                Delete
              </Button>
            }
            title="Delete this comment?"
            description="This can't be undone."
            confirmLabel="Delete"
            onConfirm={async () => {
              const neighbour = findNeighbour();
              await axios.delete(url);
              focusAfterDelete.current = () => onRemoved(neighbour);
              toast.success("Comment deleted");
              onStopEditing();
              await onChanged();
            }}
            onCloseAutoFocus={(event) => {
              if (!focusAfterDelete.current) return;
              event.preventDefault();
              focusAfterDelete.current();
            }}
          />
        )}
      </Flex>

      {isEditing ? (
        <CommentForm
          groupId={groupId}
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
        <>
          <div className="prose prose-sm max-w-none dark:prose-invert">
            <Markdown mentionNames={comment.mentionNames}>
              {comment.body}
            </Markdown>
          </div>
          <ReactionBar
            commentId={comment.id}
            reactions={comment.reactions}
            onToggle={onReact}
          />
        </>
      )}
    </Card>
  );
};

export default CommentCard;
