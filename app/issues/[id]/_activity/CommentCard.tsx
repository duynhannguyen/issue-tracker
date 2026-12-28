"use client";
import { Button, Card, Flex, Text } from "@radix-ui/themes";
import axios from "axios";
import { useEffect, useRef } from "react";
import toast from "react-hot-toast";
import { ConfirmDialog, Markdown, TimeAgo } from "@/app/_components";
import BadgeMiniIcons from "@/app/_components/BadgeMiniIcons";
import MemberBadgeAvatar from "@/app/_components/MemberBadgeAvatar";
import { useUserBadgeSummary } from "@/app/_components/UserBadgeHoverCard";
import type { ReplyItem } from "@/lib/activity";
import AttachmentList from "../_attachments/AttachmentList";
import CommentForm from "./CommentForm";
import ReactionBar from "./ReactionBar";

type Props = {
  comment: ReplyItem;
  groupId: number;
  isReply?: boolean;
  /** Live reply count for a root comment, shown in the delete warning. */
  replyCount?: number;
  /** Shows only author and body (e.g. a deleted parent kept for a reply edit). */
  hideActions?: boolean;
  isEditing: boolean;
  /** Only the open edit box keeps this card on the page. */
  isOutsideList: boolean;
  onEdit: () => void;
  onStopEditing: () => void;
  onReply?: () => void;
  /** Called right after this comment is deleted. */
  onDeleted?: () => void;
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
  isReply = false,
  replyCount = 0,
  hideActions = false,
  isEditing,
  isOutsideList,
  onEdit,
  onStopEditing,
  onReply,
  onDeleted,
  onChanged,
  onReact,
  onRemoved,
}: Props) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  // Set by a delete, for when the dialog closes.
  const focusAfterDelete = useRef<() => void>(null);
  const url = `/api/comments/${comment.id}`;
  const { id: authorId, name, image } = comment.author;
  const { data: authorBadges } = useUserBadgeSummary(authorId);
  const deleteDescription =
    !isReply && replyCount > 0
      ? `This will also delete ${replyCount} ${replyCount === 1 ? "reply" : "replies"}. This can't be undone.`
      : "This can't be undone.";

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
        <MemberBadgeAvatar
          userId={authorId}
          name={name}
          image={image}
          hoverCard
        />
        <Text size="2" color="gray" className="min-w-0 flex-1">
          <Text weight="medium" highContrast>
            {name}
          </Text>
          {authorBadges && authorBadges.topBadges.length > 0 && (
            <span className="ml-1.5 inline-flex align-middle">
              <BadgeMiniIcons badges={authorBadges.topBadges} size={14} />
            </span>
          )}{" "}
          · <TimeAgo date={comment.createdAt} />
          {comment.edited && " · edited"}
        </Text>
        {!hideActions && !isReply && !isOutsideList && onReply && (
          <Button
            size="1"
            variant="soft"
            color="gray"
            aria-label={`Reply to comment by ${name}`}
            onClick={onReply}
          >
            Reply
          </Button>
        )}
        {!hideActions && comment.canEdit && (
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
        {!hideActions && comment.canDelete && (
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
            description={deleteDescription}
            confirmLabel="Delete"
            onConfirm={async () => {
              const neighbour = findNeighbour();
              await axios.delete(url);
              focusAfterDelete.current = () => onRemoved(neighbour);
              toast.success("Comment deleted");
              onStopEditing();
              onDeleted?.();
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
          mentionNames={comment.mentionNames}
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
          <AttachmentList
            attachments={comment.attachments}
            onDeleted={hideActions ? undefined : onChanged}
          />
          {!hideActions && (
            <ReactionBar
              commentId={comment.id}
              reactions={comment.reactions}
              onToggle={onReact}
            />
          )}
        </>
      )}
    </Card>
  );
};

export default CommentCard;
