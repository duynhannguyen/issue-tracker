"use client";

import { useSession } from "next-auth/react";
import type { BadgeProfileSummary } from "@/lib/badges";
import BadgeMiniIcons from "./BadgeMiniIcons";
import UserAvatar from "./UserAvatar";
import UserBadgeHoverCard, { useUserBadgeSummary } from "./UserBadgeHoverCard";

type Props = {
  userId?: string | null;
  name?: string | null;
  image?: string | null;
  size?: "1" | "2" | "3";
  initialSummary?: BadgeProfileSummary;
  /** Wrap with the interactive profile hover card (turn off inside menus/selects). */
  hoverCard?: boolean;
  /** Show compact earned badge shapes beside the avatar. */
  showMiniBadges?: boolean;
  miniBadgeSize?: number;
};

/**
 * Reusable member avatar powered by the cached badge summary endpoint.
 * Shows the earned avatar frame everywhere, with optional hover card & mini badges.
 */
const MemberBadgeAvatar = ({
  userId,
  name,
  image,
  size = "1",
  initialSummary,
  hoverCard = false,
  showMiniBadges = false,
  miniBadgeSize = 14,
}: Props) => {
  const { data: session } = useSession();
  const { data: summary } = useUserBadgeSummary(
    userId ?? undefined,
    initialSummary,
  );

  const avatar = (
    <UserAvatar
      name={name}
      image={image}
      size={size}
      frameTier={summary?.tier.id}
    />
  );

  const content =
    hoverCard && userId ? (
      <UserBadgeHoverCard
        userId={userId}
        name={name}
        image={image}
        isSelf={session?.user.id === userId}
        initialSummary={summary}
      >
        {avatar}
      </UserBadgeHoverCard>
    ) : (
      avatar
    );

  if (!showMiniBadges || !summary || summary.topBadges.length === 0) {
    return content;
  }

  return (
    <span className="inline-flex shrink-0 items-center gap-1.5">
      {content}
      <BadgeMiniIcons badges={summary.topBadges} size={miniBadgeSize} />
    </span>
  );
};

export default MemberBadgeAvatar;
