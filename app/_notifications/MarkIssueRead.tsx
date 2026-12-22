"use client";

import { useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { useEffect } from "react";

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
    return () => document.removeEventListener("visibilitychange", markRead);
  }, [issueId, queryClient]);

  return null;
};

export default MarkIssueRead;
