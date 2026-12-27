"use client";

import {
  Box,
  DropdownMenu,
  Flex,
  Text,
  VisuallyHidden,
} from "@radix-ui/themes";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import classNames from "classnames";
import { Bell } from "lucide-react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import toast from "react-hot-toast";
import { Skeleton, TimeAgo } from "@/app/_components";
import { socket } from "@/app/_realtime/socket";
import { apiErrorMessage } from "@/app/helper/apiErrorMessage";
import { notificationText } from "@/lib/labels";
import type { NotificationDto, NotificationList } from "@/lib/notifications";
import { newestUnseen } from "./newestUnseen";
import PushToggle from "./PushToggle";

/** A toast that links to the issue, unless the user is looking at it. */
const announce = (notification: NotificationDto) => {
  const { id, issueId } = notification;
  const href = `/issues/${issueId}`;
  const isOnScreen =
    window.location.pathname === href && document.visibilityState === "visible";
  if (isOnScreen) return;
  const toastId = `notification-${id}`;
  toast(
    <Link
      href={href}
      onClick={() => toast.dismiss(toastId)}
      className="min-w-0 underline [overflow-wrap:anywhere]"
    >
      {notificationText(notification)}
    </Link>,
    // Longer than usual, and at the bottom so that it doesn't cover the bell.
    { id: toastId, duration: 8000, position: "bottom-right" }
  );
};

const NotificationMenu = () => {
  const router = useRouter();
  const menuRef = useRef<HTMLDivElement>(null);
  const { data: session, status } = useSession();
  const userId = session?.user.id;
  const queryClient = useQueryClient();
  // Set by `notified`, until the next list has arrived. A failed load leaves it
  // set on purpose: the toast then comes with the next load that works.
  const hasNews = useRef(false);
  const { data, isPending, isError, errorUpdateCount, refetch } =
    useQuery<NotificationList>({
      queryKey: ["notifications", userId],
      // With `signal`, a cancelled load stops here and can't announce anything.
      queryFn: async ({ queryKey, signal }) => {
        const { data: list } = await axios.get<NotificationList>("/api/noti", {
          signal,
        });
        if (hasNews.current) {
          hasNews.current = false;
          // Still the list from before this load.
          const previous =
            queryClient.getQueryData<NotificationList>(queryKey);
          const news = newestUnseen(
            previous?.notifications,
            list.notifications
          );
          if (news) announce(news);
        }
        return list;
      },
      staleTime: 60 * 1000,
      enabled: !!userId,
    });

  useEffect(() => {
    if (!userId) return;
    const queryKey = ["notifications", userId];
    const reload = async () => {
      // A load that is already running would bring back the old list.
      await queryClient.cancelQueries({ queryKey });
      await queryClient.invalidateQueries({ queryKey });
    };
    const onNotified = () => {
      hasNews.current = true;
      reload();
    };

    // After a connect too: signals sent while we were away are lost.
    socket?.on("connect", reload);
    socket?.on("notified", onNotified);
    return () => {
      socket?.off("connect", reload);
      socket?.off("notified", onNotified);
    };
  }, [userId, queryClient]);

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
            className="text-[--gray-11] transition-colors hover:text-[--gray-12]"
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
        <PushToggle />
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
              <TimeAgo date={notification.createdAt} />
            </Text>
          </DropdownMenu.Item>
        ))}
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  );
};

export default NotificationMenu;
