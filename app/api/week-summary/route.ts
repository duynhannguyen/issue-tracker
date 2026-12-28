import { NextResponse } from "next/server";
import { apiRoute, requireUser } from "@/lib/access";
import { getWeekly } from "@/lib/weekly";

/** What the Monday dialog shows: last week, and what is open now. */
export const GET = apiRoute(async () => {
  const user = await requireUser();
  const thisWeek = await getWeekly(user.id);
  const lastWeek = await getWeekly(user.id, thisWeek.previous);
  return NextResponse.json({
    done: lastWeek.done.length,
    previousDone: lastWeek.previousDone,
    streak: lastWeek.streak,
    inProgress: thisWeek.current!.inProgress,
    notStarted: thisWeek.current!.notStarted,
  });
});
