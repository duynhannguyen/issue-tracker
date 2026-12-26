"use client";
import { Button, Flex, Heading, Text } from "@radix-ui/themes";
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
  // The comments with an open edit box.
  const [editing, setEditing] = useState<Comment[]>([]);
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
  // it. While its edit box is open it stays in its place, so that the text is not
  // lost. It has to be in the same array as the items, or React would mount it
  // again.
  const listed = activity?.items ?? [];
  const kept = editing.filter(
    (comment) =>
      !listed.some((item) => item.type === "comment" && item.id === comment.id)
  );
  // The sort is stable, so items with equal times keep the API's order.
  const items = [...kept, ...listed].sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt)
  );

  const stopEditing = (id: number) =>
    setEditing((current) => current.filter((comment) => comment.id !== id));

  const reload = () => reread(queryClient, ["activity", issueId]);

  const toggleReaction = async (commentId: number, emoji: string) => {
    const queryKey = ["activity", issueId, limit];
    const previous = queryClient.getQueryData<Activity>(queryKey);
    const previousComment = previous?.items.find(
      (item): item is Comment =>
        item.type === "comment" && item.id === commentId
    );
    const previousReaction = previousComment?.reactions.find(
      (reaction) => reaction.emoji === emoji
    );
    queryClient.setQueryData<Activity>(queryKey, (current) => {
      if (!current) return current;
      return {
        ...current,
        items: current.items.map((item) =>
          item.type === "comment" && item.id === commentId
            ? {
                ...item,
                reactions: toggleReactionList(item.reactions, emoji),
              }
            : item
        ),
      };
    });
    try {
      await axios.post(`/api/comments/${commentId}/reactions`, { emoji });
    } catch (error) {
      if (previous !== undefined) {
        queryClient.setQueryData<Activity>(queryKey, (current) => {
          if (!current) return previous;
          return {
            ...current,
            items: current.items.map((item) =>
              item.type === "comment" && item.id === commentId
                ? {
                    ...item,
                    reactions: restoreReaction(
                      item.reactions,
                      emoji,
                      previousReaction
                    ),
                  }
                : item
            ),
          };
        });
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
            {items.map((item) =>
              item.type === "comment" ? (
                <li key={`comment-${item.id}`} tabIndex={-1}>
                  <CommentCard
                    comment={item}
                    groupId={groupId}
                    isEditing={editing.some(({ id }) => id === item.id)}
                    isOutsideList={kept.includes(item)}
                    onEdit={() => {
                      stopEditing(item.id); // never twice in the array
                      setEditing((current) => [...current, item]);
                    }}
                    onStopEditing={() => stopEditing(item.id)}
                    onChanged={reload}
                    onReact={(emoji) => toggleReaction(item.id, emoji)}
                    onRemoved={focusNear}
                  />
                </li>
              ) : (
                <ActivityItem
                  key={`change-${item.id}`}
                  marker="·"
                  name={item.actor.name}
                  text={changeText(item)}
                  date={item.createdAt}
                />
              )
            )}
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
