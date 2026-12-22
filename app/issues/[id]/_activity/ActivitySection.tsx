"use client";
import { Avatar, Button, Flex, Heading, Text } from "@radix-ui/themes";
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import axios from "axios";
import { type ReactNode, useId, useRef, useState } from "react";
import toast from "react-hot-toast";
import { Skeleton } from "@/app/_components";
import type { Activity, Person } from "@/lib/activity";
import { changeText } from "@/lib/labels";
import ActivityItem from "./ActivityItem";
import CommentCard from "./CommentCard";
import CommentForm from "./CommentForm";

type Props = {
  issueId: number;
  createdBy: Person;
  createdAt: string;
  status?: ReactNode;
};

const PAGE_SIZE = 50;
const MAX_ITEMS = 500; // The API returns no more than this.

const ActivitySection = ({ issueId, createdBy, createdAt, status }: Props) => {
  const queryClient = useQueryClient();
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [limit, setLimit] = useState(PAGE_SIZE);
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

  const reload = () =>
    queryClient.invalidateQueries({ queryKey: ["activity", issueId] });

  // For buttons that disappear or get disabled while they have the focus.
  const focusHeading = () => headingRef.current?.focus();

  return (
    <section aria-labelledby={headingId} className="mt-6 space-y-3">
      <Flex justify="between" align="center" gap="3">
        <Heading
          as="h2"
          size="4"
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
          {activity.hasOlder && limit < MAX_ITEMS && (
            <Flex justify="center">
              <Button
                variant="soft"
                color="gray"
                disabled={isPlaceholderData}
                onClick={() => {
                  focusHeading();
                  setLimit(limit + PAGE_SIZE);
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
                  <Avatar
                    src={createdBy.image ?? undefined}
                    fallback={createdBy.name[0].toUpperCase()}
                    size="1"
                    radius="full"
                  />
                }
                name={createdBy.name}
                text="created this issue"
                date={createdAt}
              />
            )}
            {activity.items.map((item) =>
              item.type === "comment" ? (
                <li key={`comment-${item.id}`}>
                  <CommentCard
                    comment={item}
                    onChanged={reload}
                    onDeleted={focusHeading}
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
