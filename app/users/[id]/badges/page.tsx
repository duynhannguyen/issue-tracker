import { Badge, Flex, Heading, Text } from "@radix-ui/themes";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { UserAvatar } from "@/app/_components";
import LiveRefresh from "@/app/_realtime/LiveRefresh";
import BadgesView from "@/app/dashboard/badges/_components/BadgesView";
import { guardPage, requireUser } from "@/lib/access";
import {
  canViewUserBadges,
  getUserBadges,
  summarizeBadges,
} from "@/lib/badges";
import prisma from "@/prisma/client";

export const metadata: Metadata = { title: "Issue Tracker | Member Badges" };

type Props = { params: Promise<{ id: string }> };

const UserBadgesPage = async ({ params }: Props) => {
  const viewer = await guardPage(requireUser());
  const { id } = await params;
  if (!id || id.includes("\u0000")) notFound();

  const allowed = await canViewUserBadges(viewer.id, id);
  if (!allowed) notFound();

  const target = await prisma.user.findUnique({
    where: { id },
    select: { id: true, name: true, image: true },
  });
  if (!target) notFound();

  const report = await getUserBadges(target.id);
  const summary = summarizeBadges(target.id, report);
  const displayName = target.name ?? "Member";
  const isSelf = viewer.id === target.id;

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <LiveRefresh />
      <Flex align="center" gap="4" wrap="wrap">
        <UserAvatar
          name={displayName}
          image={target.image}
          size="3"
          frameTier={summary.tier.id}
        />
        <div>
          <Flex align="center" gap="2" wrap="wrap">
            <Heading as="h1" size="6">
              {isSelf ? "Achievements" : `${displayName}'s badges`}
            </Heading>
            <Badge
              variant="soft"
              color={
                summary.tier.id === "amber" || summary.tier.id === "legend"
                  ? "amber"
                  : summary.tier.id === "bronze"
                    ? "orange"
                    : "gray"
              }
            >
              {summary.tier.label} Frame
            </Badge>
          </Flex>
          <Text as="p" size="2" color="gray">
            {summary.unlockedCount} of {summary.totalCount} badges collected.
          </Text>
        </div>
      </Flex>

      <BadgesView report={report} readOnly={!isSelf} />
    </div>
  );
};

export default UserBadgesPage;
