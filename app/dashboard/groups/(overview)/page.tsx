import { Flex, Heading, Text } from "@radix-ui/themes";
import type { Metadata } from "next";
import LiveRefresh from "@/app/_realtime/LiveRefresh";
import { guardPage, requireUser } from "@/lib/access";
import { getOverview } from "@/lib/overview";
import AssignedList from "../../_components/AssignedList";
import GroupCard from "../../_components/GroupCard";
import GroupDialog from "../../_components/GroupDialog";
import StatusSummary from "../../_components/StatusSummary";

export const metadata: Metadata = {
  title: "Issue Tracker | Overview",
  description: "Your groups and the state of their issues",
};

const OverviewPage = async () => {
  const user = await guardPage(requireUser());
  const { counts, groups, assigned, assignedCount } = await getOverview(
    user.id
  );

  return (
    <Flex direction="column" gap="5">
      <LiveRefresh />
      <Flex justify="between" align="center" gap="3">
        <Heading size="6">Overview</Heading>
        <GroupDialog />
      </Flex>

      {groups.length === 0 ? (
        <Text as="p" color="gray" className="panel px-4 py-10 text-center">
          You are not in a group yet. Create one, or ask a group owner to invite
          you.
        </Text>
      ) : (
        <>
          <StatusSummary counts={counts} assignedCount={assignedCount} />
          <div className="grid items-start gap-5 md:grid-cols-5">
            <section className="md:col-span-3">
              <Heading as="h2" size="3" mb="3">
                Your groups
              </Heading>
              <ul className="grid gap-3 sm:grid-cols-2">
                {groups.map((group) => (
                  <li key={group.id} className="min-w-0">
                    <GroupCard group={group} />
                  </li>
                ))}
              </ul>
            </section>
            <div className="min-w-0 md:col-span-2">
              <AssignedList issues={assigned} count={assignedCount} />
            </div>
          </div>
        </>
      )}
    </Flex>
  );
};

export default OverviewPage;
