"use client";

import {
  Box,
  DropdownMenu,
  Flex,
  Text,
  VisuallyHidden,
} from "@radix-ui/themes";
import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import classNames from "classnames";
import { Bell } from "lucide-react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import toast from "react-hot-toast";
import { Skeleton } from "@/app/_components";
import { apiErrorMessage } from "@/app/helper/apiErrorMessage";
import { timeAgo } from "@/app/helper/timeAgo";
import { notificationText } from "@/lib/labels";
import type { NotificationList } from "@/lib/notifications";

const NotificationMenu = () => {
  const router = useRouter();
  const menuRef = useRef<HTMLDivElement>(null);
  const { data: session, status } = useSession();
  const userId = session?.user.id;
  const { data, isPending, isError, errorUpdateCount, refetch } =
    useQuery<NotificationList>({
      queryKey: ["notifications", userId],
      queryFn: () => axios.get("/api/noti").then((res) => res.data),
      staleTime: 60 * 1000,
      enabled: !!userId,
    });

  const markRead = async (body: { issueId: number } | { all: true }) => {
    try {
      await axios.patch("/api/noti", body);
      await refetch();
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  };

  // A retry without data goes back to "pending". The error has to stay, or the
  // focused "Try again" item disappears and the keyboard is lost.
  const failed = isError || (!data && errorUpdateCount > 0);

  // "Try again" has the focus when a retry works and it goes away. Without this
  // the focus is left on the page, and the arrow keys stop working.
  useEffect(() => {
    if (!failed && document.activeElement === document.body) {
      menuRef.current?.focus();
    }
  }, [failed]);

  // While the session loads, the bare bell shows instead of appearing late.
  if (status === "unauthenticated") return null;
  const unread = data?.unreadCount ?? 0;

  return (
    <DropdownMenu.Root
      onOpenChange={(open) => open && userId && refetch()}
    >
      <DropdownMenu.Trigger>
        <button
          type="button"
          aria-label={
            unread ? `Notifications, ${unread} unread` : "Notifications"
          }
          className="relative"
        >
          {unread > 0 && (
            <span className="absolute -right-1 -top-2 h-4 w-4 rounded-full bg-red-500 text-center text-[9px] font-semibold leading-4 text-white">
              {unread >= 10 ? "9+" : unread}
            </span>
          )}
          <Bell
            size={24}
            className="hover:text-gray-400 transition-colors ease-in-out"
          />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content
        ref={menuRef}
        variant="soft"
        className="w-96 max-w-[calc(100vw-20px)]"
      >
        <Flex justify="between" align="center" gap="3">
          <DropdownMenu.Label>Notifications</DropdownMenu.Label>
          <DropdownMenu.Item
            disabled={unread === 0}
            onSelect={(event) => {
              event.preventDefault(); // keeps the menu open
              markRead({ all: true });
            }}
          >
            Mark all as read
          </DropdownMenu.Item>
        </Flex>
        <DropdownMenu.Separator />

        {failed && (
          <>
            <Text as="div" size="2" color="red" className="px-3 py-1">
              Couldn&apos;t load notifications
            </Text>
            <DropdownMenu.Item
              onSelect={(event) => {
                event.preventDefault();
                refetch();
              }}
            >
              Try again
            </DropdownMenu.Item>
          </>
        )}
        {isPending && !failed && (
          <Box px="3">
            <Skeleton count={3} />
          </Box>
        )}
        {data?.notifications.length === 0 && (
          <Text as="div" size="2" color="gray" className="px-3 py-2">
            No notifications yet
          </Text>
        )}

        {data?.notifications.map((notification) => (
          <DropdownMenu.Item
            key={notification.id}
            className="h-auto items-start gap-2 whitespace-normal py-2"
            onSelect={() => {
              // On the issue's own page nothing remounts, so `MarkIssueRead`
              // wouldn't run again.
              if (!notification.read) {
                markRead({ issueId: notification.issueId });
              }
              router.push(`/issues/${notification.issueId}`);
            }}
          >
            {/* Read items keep the space, so that the texts stay in line. */}
            <span
              aria-hidden="true"
              className={classNames(
                "mt-1.5 h-2 w-2 shrink-0 rounded-full",
                !notification.read && "bg-sky-600"
              )}
            />
            {!notification.read && <VisuallyHidden>Unread</VisuallyHidden>}
            <span className="min-w-0 flex-1 break-words">
              {notificationText(notification)}
            </span>
            <Text size="1" color="gray" className="shrink-0">
              {timeAgo(notification.createdAt, new Date())}
            </Text>
          </DropdownMenu.Item>
        ))}
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  );
};

export default NotificationMenu;
