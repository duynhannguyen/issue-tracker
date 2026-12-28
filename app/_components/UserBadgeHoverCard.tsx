"use client";

import { Badge, Button, Flex, HoverCard, Text } from "@radix-ui/themes";
import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import Link from "next/link";
import BadgeArt from "@/app/dashboard/badges/_components/BadgeArt";
import type { BadgeProfileSummary } from "@/lib/badges";
import UserAvatar from "./UserAvatar";

type Props = {
  userId: string;
  name?: string | null;
  image?: string | null;
  isSelf?: boolean;
  initialSummary?: BadgeProfileSummary;
  children: React.ReactNode;
};

export function useUserBadgeSummary(
  userId: string | undefined,
  initialSummary?: BadgeProfileSummary,
) {
  return useQuery<BadgeProfileSummary>({
    queryKey: ["user-badge-summary", userId],
    queryFn: async () => {
      const { data } = await axios.get<BadgeProfileSummary>(
        `/api/users/${encodeURIComponent(userId!)}/badges`,
      );
      return data;
    },
    enabled: Boolean(userId),
    initialData: initialSummary,
    staleTime: 60_000,
    retry: false,
  });
}

/** Shows a teammate's badge frame tier, progress, and top earned badges on hover. */
const UserBadgeHoverCard = ({
  userId,
  name,
  image,
  isSelf = false,
  initialSummary,
  children,
}: Props) => {
  const { data: summary } = useUserBadgeSummary(userId, initialSummary);
  const displayName = name ?? "Member";
  const href = isSelf ? "/dashboard/badges" : `/users/${userId}/badges`;

  return (
    <HoverCard.Root openDelay={220} closeDelay={120}>
      <HoverCard.Trigger>
        <span className="inline-flex cursor-pointer items-center">
          {children}
        </span>
      </HoverCard.Trigger>
      <HoverCard.Content maxWidth="280px" size="2">
        <div className="space-y-3">
          <Flex align="center" gap="3">
            <UserAvatar
              name={displayName}
              image={image}
              size="3"
              frameTier={summary?.tier.id}
            />
            <div className="min-w-0 flex-1">
              <Text as="div" size="3" weight="bold" truncate>
                {displayName}
              </Text>
              {summary ? (
                <Flex align="center" gap="1" wrap="wrap">
                  <Badge
                    size="1"
                    variant="soft"
                    color={
                      summary.tier.id === "amber" ||
                      summary.tier.id === "legend"
                        ? "amber"
                        : summary.tier.id === "bronze"
                          ? "orange"
                          : "gray"
                    }
                  >
                    {summary.tier.label}
                  </Badge>
                  <Text size="1" color="gray" className="tabular-nums">
                    {summary.unlockedCount} / {summary.totalCount} badges
                  </Text>
                </Flex>
              ) : (
                <Text size="1" color="gray">
                  Loading badges…
                </Text>
              )}
            </div>
          </Flex>

          {summary && (
            <>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[--gray-4]">
                <div
                  className="h-full rounded-full bg-[--accent-9]"
                  style={{ width: `${summary.percent}%` }}
                />
              </div>

              {summary.topBadges.length > 0 ? (
                <div className="flex items-center justify-around rounded-lg border border-[--gray-6] bg-[--gray-2] px-2 py-2.5">
                  {summary.topBadges.map((badge) => (
                    <div
                      key={badge.id}
                      className="flex flex-col items-center gap-1"
                    >
                      <BadgeArt badge={badge} unlocked size={52} />
                    </div>
                  ))}
                </div>
              ) : (
                <Text as="p" size="1" color="gray" className="text-center">
                  No badges earned yet.
                </Text>
              )}

              <Button asChild size="1" variant="soft" className="w-full">
                <Link href={href}>
                  {isSelf ? "View my badges" : "View badge collection"}
                </Link>
              </Button>
            </>
          )}
        </div>
      </HoverCard.Content>
    </HoverCard.Root>
  );
};

export default UserBadgeHoverCard;
