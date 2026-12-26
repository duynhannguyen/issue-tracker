"use client";
import { Button, Card, Flex, Heading, Text } from "@radix-ui/themes";
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import axios from "axios";
import { type ReactNode, useId, useRef, useState } from "react";
import toast from "react-hot-toast";
import { Skeleton, UserAvatar } from "@/app/_components";
import { apiErrorMessage } from "@/app/helper/apiErrorMessage";
import { reread } from "@/app/helper/reread";
import type {
  Activity,
  ActivityItem as Item,
  Person,
  ReplyItem,
} from "@/lib/activity";
import {
  DEFAULT_ACTIVITY_LIMIT,
  MAX_ACTIVITY_LIMIT,
} from "@/lib/activityConstants";
import { changeText } from "@/lib/labels";
import type { ReactionSummary } from "@/lib/reactions";
import ActivityItem from "./ActivityItem";
import CommentCard from "./CommentCard";
import CommentForm from "./CommentForm";

type Comment = Extract<Item, { type: "comment" }>;
type EditingComment = Comment | ReplyItem;

function findCommentInActivity(
  activity: Activity | undefined,
  commentId: number
): ReplyItem | undefined {
  if (!activity) return undefined;
  for (const item of activity.items) {
    if (item.type !== "comment") continue;
    if (item.id === commentId) return item;
    const reply = item.replies.find((entry) => entry.id === commentId);
    if (reply) return reply;
  }
  return undefined;
}

function mapCommentInActivity(
  activity: Activity,
  commentId: number,
  update: (comment: ReplyItem) => ReactionSummary[]
): Activity {
  return {
    ...activity,
    items: activity.items.map((item) => {
      if (item.type !== "comment") return item;
      if (item.id === commentId) {
        return { ...item, reactions: update(item) };
      }
      if (!item.replies.some((reply) => reply.id === commentId)) return item;
      return {
        ...item,
        replies: item.replies.map((reply) =>
          reply.id === commentId
            ? { ...reply, reactions: update(reply) }
            : reply
        ),
      };
    }),
  };
}

function toggleReactionList(
  reactions: ReactionSummary[],
  emoji: string
): ReactionSummary[] {
  const existing = reactions.find((reaction) => reaction.emoji === emoji);
  if (existing?.reactedByMe) {
    return existing.count <= 1
      ? reactions.filter((reaction) => reaction.emoji !== emoji)
      : reactions.map((reaction) =>
          reaction.emoji === emoji
            ? { ...reaction, count: reaction.count - 1, reactedByMe: false }
            : reaction
        );
  }
  if (existing) {
    return reactions.map((reaction) =>
      reaction.emoji === emoji
        ? { ...reaction, count: reaction.count + 1, reactedByMe: true }
        : reaction
    );
  }
  return [...reactions, { emoji, count: 1, reactedByMe: true, names: [] }];
}

function restoreReaction(
  reactions: ReactionSummary[],
  emoji: string,
  previousReaction: ReactionSummary | undefined
): ReactionSummary[] {
  if (!previousReaction) {
    return reactions.filter((reaction) => reaction.emoji !== emoji);
  }
  return reactions.some((reaction) => reaction.emoji === emoji)
    ? reactions.map((reaction) =>
        reaction.emoji === emoji ? previousReaction : reaction
      )
    : [...reactions, previousReaction];
}

type Props = {
  issueId: number;
  groupId: number;
  createdBy: Person;
  createdAt: string;
  status?: ReactNode;
};

const ActivitySection = ({
  issueId,
  groupId,
  createdBy,
  createdAt,
  status,
}: Props) => {
  const queryClient = useQueryClient();
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [limit, setLimit] = useState(DEFAULT_ACTIVITY_LIMIT);
  // The comments (root or reply) with an open edit box.
  const [editing, setEditing] = useState<EditingComment[]>([]);
  // Root comment snapshot for each edited reply (with `replies: []`), so if
  // the parent leaves `listed` the nested `<ol>` keeps the reply mounted in place.
  const [editingParents, setEditingParents] = useState<Record<number, Comment>>(
    {}
  );
  // Root comment ids with an open reply box, preserved across live refetches.
  const [replyingToIds, setReplyingToIds] = useState<number[]>([]);
  const { data, error, isPlaceholderData, refetch } = useQuery<Activity>({
    queryKey: ["activity", issueId, limit],
    queryFn: () =>
      axios
        .get(`/api/issue/${issueId}/activity`, { params: { limit } })
        .then((res) => res.data),
    placeholderData: keepPreviousData,
  });

  // `keepPreviousData` covers loading a longer list, but not failing to. Without
  // this the list, and any open edit box in it, would leave the page.
  const [lastData, setLastData] = useState(data);
  if (data && data !== lastData) setLastData(data);
  const activity = data ?? lastData;

  // New activity can push a comment past `limit`, and the group owner can delete
  // it or its parent. While its edit box is open it stays in its place, so that
  // the text is not lost. It has to stay in the same array and `<ol>` nesting
  // (keeping its parent wrapper when needed), or React would mount it again.
  const listed = activity?.items ?? [];
  const listedRootIds = new Set(
    listed.flatMap((item) => (item.type === "comment" ? [item.id] : []))
  );
  const listedReplyIds = new Set(
    listed.flatMap((item) =>
      item.type === "comment" ? item.replies.map((reply) => reply.id) : []
    )
  );
  const keptRoots = editing.filter(
    (comment): comment is Comment =>
      "replies" in comment && !listedRootIds.has(comment.id)
  );
  const keptReplies = editing.filter(
    (comment): comment is ReplyItem =>
      !("replies" in comment) && !listedReplyIds.has(comment.id)
  );
  const keptRootIds = new Set(keptRoots.map((comment) => comment.id));
  const keptReplyIds = new Set(keptReplies.map((reply) => reply.id));
  const keptParents: Comment[] = [];
  const keptParentIds = new Set<number>();
  for (const reply of keptReplies) {
    const parent = editingParents[reply.id];
    if (
      !parent ||
      listedRootIds.has(parent.id) ||
      keptRootIds.has(parent.id) ||
      keptParentIds.has(parent.id)
    ) {
      continue;
    }
    keptParentIds.add(parent.id);
    keptParents.push(parent);
  }

  // The sort is stable, so items with equal times keep the API's order.
  const items: Item[] = [...keptRoots, ...keptParents, ...listed].sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt)
  );

  const startEditing = (comment: EditingComment, parent: Comment | null) => {
    setEditing((current) => [
      ...current.filter((entry) => entry.id !== comment.id),
      comment,
    ]);
    setEditingParents((current) => {
      if (parent === null) {
        if (!(comment.id in current)) return current;
        const next = { ...current };
        delete next[comment.id];
        return next;
      }
      return { ...current, [comment.id]: { ...parent, replies: [] } };
    });
  };

  const stopEditing = (id: number) => {
    setEditing((current) => current.filter((comment) => comment.id !== id));
    setEditingParents((current) => {
      if (!(id in current)) return current;
      const next = { ...current };
      delete next[id];
      return next;
    });
  };

  const startReplying = (commentId: number) =>
    setReplyingToIds((current) =>
      current.includes(commentId) ? current : [...current, commentId]
    );

  const stopReplying = (commentId: number) =>
    setReplyingToIds((current) => current.filter((id) => id !== commentId));

  const reload = () => reread(queryClient, ["activity", issueId]);

  const toggleReaction = async (commentId: number, emoji: string) => {
    const queryKey = ["activity", issueId, limit];
    const previous = queryClient.getQueryData<Activity>(queryKey);
    const previousComment = findCommentInActivity(previous, commentId);
    const previousReaction = previousComment?.reactions.find(
      (reaction) => reaction.emoji === emoji
    );
    queryClient.setQueryData<Activity>(queryKey, (current) =>
      current
        ? mapCommentInActivity(current, commentId, (comment) =>
            toggleReactionList(comment.reactions, emoji)
          )
        : current
    );
    try {
      await axios.post(`/api/comments/${commentId}/reactions`, { emoji });
    } catch (error) {
      if (previous !== undefined) {
        queryClient.setQueryData<Activity>(queryKey, (current) =>
          current
            ? mapCommentInActivity(current, commentId, (comment) =>
                restoreReaction(comment.reactions, emoji, previousReaction)
              )
            : previous
        );
      }
      toast.error(apiErrorMessage(error));
    } finally {
      await reload();
    }
  };

  // For buttons that disappear or get disabled while they have the focus.
  const focusHeading = () => headingRef.current?.focus();

  // For a comment that leaves the list. Not scrolling keeps the reader's place.
  const focusNear = (neighbour: HTMLElement | null) => {
    const target = neighbour?.isConnected ? neighbour : headingRef.current;
    target?.focus({ preventScroll: true });
  };

  return (
    <section aria-labelledby={headingId} className="panel space-y-3 p-4">
      <Flex justify="between" align="center" gap="3">
        <Heading
          as="h2"
          size="3"
          id={headingId}
          ref={headingRef}
          tabIndex={-1}
        >
          Activity
        </Heading>
        {status}
      </Flex>

      {error && (
        <Flex role="alert" align="center" gap="3">
          <Text size="2" color="red">
            Couldn&apos;t load activity
          </Text>
          <Button
            variant="soft"
            onClick={() => {
              focusHeading();
              refetch();
            }}
          >
            Try again
          </Button>
        </Flex>
      )}
      {!activity && !error && <Skeleton count={3} />}

      {activity && (
        <>
          {activity.hasOlder && limit < MAX_ACTIVITY_LIMIT && (
            <Flex justify="center">
              <Button
                variant="soft"
                color="gray"
                disabled={isPlaceholderData}
                onClick={() => {
                  focusHeading();
                  setLimit(limit + DEFAULT_ACTIVITY_LIMIT);
                }}
              >
                Show older activity
              </Button>
            </Flex>
          )}
          <ol className="space-y-3 [overflow-wrap:anywhere]">
            {!activity.hasOlder && (
              <ActivityItem
                marker={
                  <UserAvatar name={createdBy.name} image={createdBy.image} />
                }
                name={createdBy.name}
                text="created this issue"
                date={createdAt}
              />
            )}
            {items.map((item) => {
              if (item.type !== "comment") {
                return (
                  <ActivityItem
                    key={`change-${item.id}`}
                    marker="·"
                    name={item.actor.name}
                    text={changeText(item)}
                    date={item.createdAt}
                  />
                );
              }
              const isParentOnly = keptParentIds.has(item.id);
              const extraReplies = keptReplies.filter(
                (reply) =>
                  editingParents[reply.id]?.id === item.id &&
                  !item.replies.some((existing) => existing.id === reply.id)
              );
              const replies = [...extraReplies, ...item.replies].sort((a, b) =>
                a.createdAt.localeCompare(b.createdAt)
              );
              const isReplying = replyingToIds.includes(item.id);
              return (
                <li
                  key={`comment-${item.id}`}
                  tabIndex={-1}
                  className="space-y-2"
                >
                  <CommentCard
                    comment={item}
                    groupId={groupId}
                    replyCount={item.replies.length}
                    hideActions={isParentOnly}
                    isEditing={editing.some(({ id }) => id === item.id)}
                    isOutsideList={keptRootIds.has(item.id) || isParentOnly}
                    onEdit={() => startEditing(item, null)}
                    onStopEditing={() => stopEditing(item.id)}
                    onReply={() => startReplying(item.id)}
                    onDeleted={() => stopReplying(item.id)}
                    onChanged={reload}
                    onReact={(emoji) => toggleReaction(item.id, emoji)}
                    onRemoved={focusNear}
                  />
                  {(replies.length > 0 || isReplying) && (
                    <ol className="ml-6 space-y-2 border-l-2 border-[--gray-5] pl-3">
                      {replies.map((reply) => (
                        <li key={`comment-${reply.id}`} tabIndex={-1}>
                          <CommentCard
                            comment={reply}
                            groupId={groupId}
                            isReply
                            isEditing={editing.some(
                              ({ id }) => id === reply.id
                            )}
                            isOutsideList={keptReplyIds.has(reply.id)}
                            onEdit={() => startEditing(reply, item)}
                            onStopEditing={() => stopEditing(reply.id)}
                            onChanged={reload}
                            onReact={(emoji) => toggleReaction(reply.id, emoji)}
                            onRemoved={focusNear}
                          />
                        </li>
                      ))}
                      {isReplying && (
                        <li>
                          <Card className="z-10 isolate overflow-visible [contain:none]">
                            <CommentForm
                              groupId={groupId}
                              submitLabel="Reply"
                              placeholder={`Reply to ${item.author.name}…`}
                              ariaLabel={`Reply to comment by ${item.author.name}`}
                              autoFocus
                              onCancel={() => stopReplying(item.id)}
                              onSubmit={async (body) => {
                                await axios.post(
                                  `/api/issue/${issueId}/comments`,
                                  { body, parentId: item.id }
                                );
                                toast.success("Reply added");
                                await reload();
                                stopReplying(item.id);
                              }}
                            />
                          </Card>
                        </li>
                      )}
                    </ol>
                  )}
                </li>
              );
            })}
          </ol>
        </>
      )}

      <CommentForm
        groupId={groupId}
        submitLabel="Comment"
        onSubmit={async (body) => {
          await axios.post(`/api/issue/${issueId}/comments`, { body });
          toast.success("Comment added");
          await reload();
        }}
      />
    </section>
  );
};

export default ActivitySection;
