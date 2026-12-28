import {
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
} from "@radix-ui/react-icons";
import { Flex, Heading, IconButton, Text } from "@radix-ui/themes";
import type { Metadata } from "next";
import Link from "next/link";
import LiveRefresh from "@/app/_realtime/LiveRefresh";
import { guardPage, requireUser } from "@/lib/access";
import { weekChange } from "@/lib/weekChange";
import { getWeekly, type Weekly } from "@/lib/weekly";

export const metadata: Metadata = { title: "Issue Tracker | My week" };

const dayMonth = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const weekday = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  timeZone: "Asia/Ho_Chi_Minh",
});
const short = (iso: string) => dayMonth.format(new Date(iso));

type Props = { searchParams: Promise<{ week?: string }> };

const WeekPage = async ({ searchParams }: Props) => {
  const user = await guardPage(requireUser());
  const week = await getWeekly(user.id, (await searchParams).week);

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <LiveRefresh />
      <Flex justify="between" align="center" gap="3" wrap="wrap">
        <Heading as="h1" size="6">
          My week
        </Heading>
        <Flex align="center" gap="3">
          <WeekLink week={week.previous} label="Previous week">
            <ChevronLeftIcon />
          </WeekLink>
          <Text size="2" weight="medium">
            {short(week.start)} – {short(week.end)}
          </Text>
          {week.next ? (
            <WeekLink week={week.next} label="Next week">
              <ChevronRightIcon />
            </WeekLink>
          ) : (
            <IconButton
              variant="soft"
              color="gray"
              disabled
              aria-label="Next week"
            >
              <ChevronRightIcon />
            </IconButton>
          )}
        </Flex>
      </Flex>

      <Summary week={week} />

      <section aria-labelledby="done-heading" className="panel">
        <div className="border-b border-[--gray-6] px-4 py-3">
          <Heading as="h2" size="3" id="done-heading">
            Done
          </Heading>
        </div>
        {week.done.length === 0 ? (
          <Text as="p" color="gray" className="px-4 py-6 text-center">
            {week.current
              ? "Nothing done yet this week. Close one issue to start."
              : "Nothing was done this week."}
          </Text>
        ) : (
          <ul className="divide-y divide-[--gray-6]">
            {week.done.map((issue) => (
              <li key={issue.id}>
                <Link
                  href={`/issues/${issue.id}`}
                  className="flex items-center gap-3 px-4 py-3 hover:bg-[--gray-3]"
                >
                  <CheckIcon
                    aria-hidden
                    className="shrink-0 text-[--green-11]"
                  />
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                    {issue.title}
                  </span>
                  <Text size="1" color="gray">
                    {weekday.format(issue.doneAt)}
                  </Text>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};

const WeekLink = ({
  week,
  label,
  children,
}: {
  week: string;
  label: string;
  children: React.ReactNode;
}) => (
  <IconButton asChild variant="soft" color="gray">
    <Link href={`/dashboard/week?week=${week}`} aria-label={label}>
      {children}
    </Link>
  </IconButton>
);

const Summary = ({ week }: { week: Weekly }) => {
  const max = Math.max(1, ...week.chart.map((w) => w.done));
  const count = week.done.length;

  return (
    <section aria-label="Summary" className="panel space-y-5 p-5 text-center">
      <div>
        <p data-testid="done-count" className="text-6xl font-bold">
          {count}
        </p>
        <Text as="p" weight="medium">
          {count === 1 ? "issue done" : "issues done"}
        </Text>
        <Text as="p" size="2" color="gray">
          {weekChange(count, week.previousDone)}
          {week.streak > 1 && ` · ${week.streak} weeks in a row`}
        </Text>
      </div>

      <ol
        aria-label="Issues done in the last 8 weeks"
        className="flex items-end gap-2"
      >
        {week.chart.map((w) => (
          <li key={w.start} className="min-w-0 flex-1">
            <span className="block text-xs font-medium">{w.done}</span>
            <div aria-hidden className="flex h-20 items-end">
              <div
                className={`w-full rounded-t ${w.start === week.start ? "bg-[--accent-9]" : "bg-[--gray-7]"}`}
                style={{ height: `${Math.max(2, (w.done / max) * 100)}%` }}
              />
            </div>
            <span className="block text-xs text-[--gray-11]">
              <span className="sr-only">Week of </span>
              {short(w.start)}
            </span>
          </li>
        ))}
      </ol>

      <dl className="flex flex-wrap justify-center gap-x-8 gap-y-2 border-t border-[--gray-6] pt-4">
        <Stat label="Newly assigned" value={week.newlyAssigned} />
        {week.current && (
          <>
            <Stat label="In progress" value={week.current.inProgress} />
            <Stat label="Not started" value={week.current.notStarted} />
          </>
        )}
      </dl>
    </section>
  );
};

const Stat = ({ label, value }: { label: string; value: number }) => (
  <div>
    <dt className="text-sm text-[--gray-11]">{label}</dt>
    <dd className="text-2xl font-bold">{value}</dd>
  </div>
);

export default WeekPage;
