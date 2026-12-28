import { Flex, Heading, Text } from "@radix-ui/themes";
import type { Metadata } from "next";
import LiveRefresh from "@/app/_realtime/LiveRefresh";
import { guardPage, requireUser } from "@/lib/access";
import { getUserBadges } from "@/lib/badges";
import BadgesView from "./_components/BadgesView";

export const metadata: Metadata = { title: "Issue Tracker | Badges" };

const BadgesPage = async () => {
  const user = await guardPage(requireUser());
  const report = await getUserBadges(user.id);

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <LiveRefresh />
      <Flex
        justify="between"
        align={{ initial: "start", sm: "end" }}
        direction={{ initial: "column", sm: "row" }}
        gap="1"
      >
        <div>
          <Heading as="h1" size="6">
            Achievements
          </Heading>
          <Text as="p" size="2" color="gray">
            Collect all {report.totalCount} badges as you close issues, collaborate, and build habits.
          </Text>
        </div>
      </Flex>

      <BadgesView report={report} />
    </div>
  );
};

export default BadgesPage;
