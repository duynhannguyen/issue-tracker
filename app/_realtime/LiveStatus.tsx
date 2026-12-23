"use client";

import { Text } from "@radix-ui/themes";
import classNames from "classnames";
import { useRealtimeStatus } from "./RealtimeProvider";

/** Whether this page updates by itself. Nothing when realtime is off. */
const LiveStatus = () => {
  const status = useRealtimeStatus();
  if (status === "off") return null;

  return (
    <Text role="status" size="2" color="gray">
      <span
        aria-hidden="true"
        className={classNames(
          "mr-1.5 inline-block h-2 w-2 rounded-full",
          status === "live" ? "bg-green-600" : "bg-gray-400"
        )}
      />
      {status === "live" ? "Live" : "Connecting…"}
    </Text>
  );
};

export default LiveStatus;
