"use client";

import { useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { useEffect } from "react";
import { socket } from "@/app/_realtime/socket";

/** Marks this issue's notifications as read while its page is on screen. */
const MarkIssueRead = ({ issueId }: { issueId: number }) => {
  const queryClient = useQueryClient();

  useEffect(() => {
    const markRead = async () => {
      // A page in a background tab hasn't been seen.
      if (document.visibilityState !== "visible") return;
      try {
        await axios.patch("/api/noti", { issueId });
        const queryKey = ["notifications"];
        // A first load that is still running would bring back the old answer.
        await queryClient.cancelQueries({ queryKey });
        await queryClient.invalidateQueries({ queryKey });
      } catch {
        // They stay unread, which is what the bell shows.
      }
    };

    markRead();
    document.addEventListener("visibilitychange", markRead);
    // News that arrives while the page is open has been seen too. After a
    // connect there may be some that had no signal.
    socket?.on("notified", markRead);
    socket?.on("connect", markRead);
    return () => {
      document.removeEventListener("visibilitychange", markRead);
      socket?.off("notified", markRead);
      socket?.off("connect", markRead);
    };
  }, [issueId, queryClient]);

  return null;
};

export default MarkIssueRead;
