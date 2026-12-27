"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { reread } from "@/app/helper/reread";
import { type ChangedSignal, socket } from "./socket";

// Signals that arrive close together cause one refresh.
const WAIT_MS = 300;

// Next keeps visited pages in memory and shows them again on Back. `stale` says
// that something changed which no page on screen has read, so the next one to
// appear has to refresh. `router.refresh()` empties that memory, so one flag is
// enough for all pages.
let stale = false;
let mounted = 0;

// For signals that arrive while no `LiveRefresh` is on screen.
const onUnheard = () => {
  if (mounted === 0) stale = true;
};
socket?.on("changed", onUnheard);
socket?.on("connect", onUnheard);

type Props = { groupId?: number; issueId?: number };

/**
 * Reads the page again when the server says its group or issue changed. Without
 * `issueId`, every change in the group counts. Without `groupId`, every change
 * in any of the user's groups counts.
 */
const LiveRefresh = ({ groupId, issueId }: Props) => {
  const router = useRouter();
  const queryClient = useQueryClient();

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;

    const refresh = () => {
      timer = undefined;
      router.refresh();
      if (groupId) reread(queryClient, ["members", groupId]);
      if (groupId) reread(queryClient, ["labels", groupId]);
      if (issueId) reread(queryClient, ["activity", issueId]);
    };
    const refreshSoon = () => {
      timer ??= setTimeout(refresh, WAIT_MS);
    };
    const onChanged = (signal: ChangedSignal) => {
      const isForThisPage =
        (!groupId || signal.groupId === groupId) &&
        (!issueId || !signal.issueId || signal.issueId === issueId);
      if (isForThisPage) refreshSoon();
      else stale = true; // for another page, which may be in memory
    };

    mounted++;
    socket?.on("changed", onChanged);
    // Anything may have changed while we were not connected.
    socket?.on("connect", refreshSoon);
    if (stale) {
      stale = false;
      refresh();
    }

    return () => {
      mounted--;
      socket?.off("changed", onChanged);
      socket?.off("connect", refreshSoon);
      // Leaving before the refresh: leave it to the next page.
      if (timer) {
        clearTimeout(timer);
        stale = true;
      }
    };
  }, [groupId, issueId, router, queryClient]);

  return null;
};

export default LiveRefresh;
