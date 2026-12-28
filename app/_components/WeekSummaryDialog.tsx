"use client";
import { Button, Dialog, Flex, IconButton, Text } from "@radix-ui/themes";
import { Cross2Icon } from "@radix-ui/react-icons";
import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { weekStartOf } from "@/lib/week";
import { weekChange } from "@/lib/weekChange";
import { weekSeenKey } from "@/lib/weekSeen";

type Summary = {
  done: number;
  previousDone: number;
  streak: number;
  inProgress: number;
  notStarted: number;
};

// The dialog itself is the only writer, so there is nothing to subscribe to.
const subscribe = () => () => {};

const readSeen = (userId: string) => {
  try {
    return localStorage.getItem(weekSeenKey(userId));
  } catch {
    // No storage: show it, and remember only until the next reload.
    return null;
  }
};

/** Shows last week once, on the first page the user opens in a new week. */
const WeekSummaryDialog = () => {
  const userId = useSession().data?.user?.id;
  const pathname = usePathname();
  const week = weekStartOf(new Date());
  // Undefined on the server and while nobody is signed in.
  const seen = useSyncExternalStore(
    subscribe,
    () => (userId ? readSeen(userId) : undefined),
    () => undefined,
  );
  const [closed, setClosed] = useState("");
  const current = `${userId}:${week}`;

  // The week page already shows these numbers.
  const wanted =
    seen !== undefined &&
    seen !== week &&
    closed !== current &&
    pathname !== "/dashboard/week";
  const { data } = useQuery<Summary>({
    queryKey: ["week-summary", userId, week],
    queryFn: () => axios.get("/api/week-summary").then((res) => res.data),
    enabled: wanted,
  });

  if (!userId || !wanted || !data) return null;

  const close = () => {
    try {
      localStorage.setItem(weekSeenKey(userId), week);
    } catch {}
    setClosed(current);
  };

  return (
    <Dialog.Root open onOpenChange={(open) => !open && close()}>
      <Dialog.Content maxWidth="400px" className="text-center">
        <Flex justify="between" align="start" gap="3">
          <Dialog.Title mb="0">Your last week</Dialog.Title>
          <Dialog.Close>
            <IconButton variant="ghost" color="gray" aria-label="Dismiss">
              <Cross2Icon />
            </IconButton>
          </Dialog.Close>
        </Flex>

        <p className="mt-4 text-6xl font-bold">{data.done}</p>
        <Text as="p" weight="medium">
          {data.done === 1 ? "issue done" : "issues done"}
        </Text>
        <Dialog.Description size="2" color="gray">
          {data.done === 0
            ? "A new week, a fresh start."
            : weekChange(data.done, data.previousDone)}
          {data.streak > 1 && ` · ${data.streak} weeks in a row`}
        </Dialog.Description>
        <Text as="p" size="2" mt="4">
          In progress {data.inProgress} · Not started {data.notStarted}
        </Text>

        <Flex mt="5" gap="3" justify="end">
          <Dialog.Close>
            <Button variant="soft" color="gray">
              Close
            </Button>
          </Dialog.Close>
          <Button asChild>
            <Link href="/dashboard/week" onClick={close}>
              See My week
            </Link>
          </Button>
        </Flex>
      </Dialog.Content>
    </Dialog.Root>
  );
};

export default WeekSummaryDialog;
